import { NextResponse } from 'next/server'
import { createHash } from 'node:crypto'
import { requireCliente, caricaSocial } from '@/lib/social-ped-server'
import { createActorClient } from '@/lib/supabase/admin'
import { buildObjectKey, deleteObject, isStorageConfigured, putObject } from '@/lib/storage/s3'
import { isStorageUuid } from '@/lib/storage/access'
import { NOTE_MAX, PDF_MAX_BYTES, giornoValido, meseValido, rifiutaPdf, risolviCanva } from '@/lib/social-ped'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const no = (error: string, status = 400) => NextResponse.json({ error }, { status })

/* §508 — POST /api/social/ped: consegna una versione del PED (PDF o Canva).
   Prima il permesso, poi i controlli sui byte veri, poi l'oggetto, poi la riga.
   Se la riga non nasce l'oggetto si toglie: niente versioni fantasma. */
export async function POST(req: Request) {
  // il tetto prima di leggere il corpo, con un margine per i campi del modulo
  if (Number(req.headers.get('content-length') ?? 0) > PDF_MAX_BYTES + 64 * 1024) return no('Il PDF supera 25 MB.', 413)
  let form: FormData
  try { form = await req.formData() } catch { return no('Invio incompleto: riprova.') }
  const campo = (k: string) => { const v = form.get(k); return typeof v === 'string' ? v : '' }

  const clientId = campo('clientId'), periodo = campo('periodo'), scadenza = campo('scadenza')
  const idem = campo('invio'), note = campo('note').trim(), tipo = campo('tipo'), invia = campo('modo') === 'invia'
  const attesa = Number(campo('versione'))
  if (!isStorageUuid(clientId) || !isStorageUuid(idem) || !Number.isInteger(attesa) || attesa < 0) return no('Richiesta non valida')
  if (!meseValido(periodo)) return no('Seleziona un mese valido.')
  if (!giornoValido(scadenza)) return no('Indica la scadenza della consegna.')
  if (note.length > NOTE_MAX) return no(`Le note arrivano al massimo a ${NOTE_MAX} caratteri.`)

  let chi
  try { chi = await requireCliente(clientId) } catch (e) { return no((e as Error).message, 403) }
  if (chi.capacita.sola_lettura) return no('Accesso in sola lettura', 403)

  const letti = await caricaSocial(chi, clientId)
  if (!letti.ok) return no(letti.errore, 503)
  const cliente = letti.dati.clienti[0]
  if (!cliente) return no('Cliente non disponibile', 404)

  const db = createActorClient(chi.userId)
  let canva: string | null = null, chiave: string | null = null, nome: string | null = null, size: number | null = null, sha: string | null = null

  if (tipo === 'canva') {
    try { canva = await risolviCanva(campo('canva')) } catch (e) { return no((e as Error).message) }
  } else if (tipo === 'pdf') {
    const file = form.get('pdf')
    if (!(file instanceof File)) return no('Seleziona il PDF del PED.')
    const bytes = Buffer.from(await file.arrayBuffer())
    const motivo = rifiutaPdf({ name: file.name, size: bytes.length, testa: bytes.subarray(0, 5).toString('latin1') })
    if (motivo) return no(motivo, bytes.length > PDF_MAX_BYTES ? 413 : 400)
    if (!isStorageConfigured()) return no('L’archivio dei file non è configurato.', 503)
    chiave = buildObjectKey('social', file.name, clientId)
    nome = file.name.slice(0, 240); size = bytes.length
    sha = createHash('sha256').update(bytes).digest('hex')
    try { await putObject(chiave, bytes, 'application/pdf') } catch { return no('L’archivio dei file non risponde: il PED non è stato salvato.', 502) }
  } else return no('Scegli PDF o link Canva.')

  const { data, error } = await db.rpc('social_ped_consegna', {
    p_actor: chi.userId, p_client: clientId, p_period: `${periodo}-01`, p_due: scadenza, p_kind: tipo, p_canva: canva,
    p_key: chiave, p_name: nome, p_size: size, p_sha: sha, p_notes: note,
    p_brands: cliente.brand.map(b => b.nome), p_invia: invia, p_attesa: attesa, p_idem: idem,
  })
  // un invio ripetuto restituisce la versione di prima: l'oggetto appena salito è di troppo
  if (chiave) {
    const usato = error ? null : await db.from('social_ped_versions').select('storage_key').eq('idempotency_key', idem).maybeSingle()
    if (error || (usato && !usato.error && usato.data?.storage_key !== chiave)) {
      try { await deleteObject(chiave) } catch { console.error('Social: PDF orfano sullo storage', chiave) }
    }
  }
  if (error) {
    if (error.code === 'P0001') return no(error.message, 409)
    console.error('Social consegna', error.code, error.message)
    return no('Il PED non è stato salvato. Riprova.', 500)
  }
  /* §516 — di un PED si conserva solo l'ultimo file: i superati escono dallo
     storage. La riga si segna **dopo** che i byte sono andati; se lo storage non
     risponde resta com'è e si ritenta alla consegna successiva. */
  const vecchi = await db.from('social_ped_versions').select('id, storage_key, number').eq('ped_id', data).not('storage_key', 'is', null).order('number', { ascending: false })
  const corrente = await db.from('social_peds').select('current_version').eq('id', data).single()
  if (!vecchi.error && !corrente.error) {
    for (const v of (vecchi.data ?? []).filter(v => v.number < corrente.data.current_version)) {
      try {
        await deleteObject(v.storage_key as string)
        const segnata = await db.from('social_ped_versions').update({ storage_key: null, removed_at: new Date().toISOString() }).eq('id', v.id)
        if (segnata.error) console.error('Social: file tolto ma versione non segnata', v.id, segnata.error.message)
      } catch { console.error('Social: file superato non eliminato', v.storage_key) }
    }
  }
  return NextResponse.json({ ped: data })
}
