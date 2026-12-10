import { createAdminClient } from '@/lib/supabase/admin'
import { fatturatoDichiarato } from '@/lib/sales-ads'
import { giornoEOraRoma } from '@/lib/sales-timeline'
import { SENZA_CAMPAGNA, sezioneDi, type RigaGrowth } from '@/lib/growth'
import type { Fase } from '@/lib/sales-stages'

/**
 * §582 — le righe di Growth. **Il taglio sta qui**: si leggono solo le colonne che il riquadro mostra
 * (azienda, arrivo, origine Meta, motivo di chi si è perso) e la fase diventa una delle quattro sezioni
 * prima di uscire. Contatti, note, valori, proprietari, fase vera non vengono nemmeno chiesti al database.
 * Col service role perché chi guarda non ha accesso ai lead (RLS di `deals`): il perimetro lo fa questa funzione,
 * e la pagina che la chiama controlla il ruolo.
 */
export async function leggiGrowth(): Promise<{ righe: RigaGrowth[]; oggi: string; errore?: string }> {
  const db = createAdminClient()
  const oggi = giornoEOraRoma(Date.now()).giorno
  const [d, f, m] = await Promise.all([
    db.from('deals').select('id,company_name,stage,created_at,lead_origine,motivo_perso').order('created_at', { ascending: false }).limit(5000),
    db.from('sales_stages').select('chiave,etichetta,ruolo,tinta,ordine,attiva'),
    db.from('sales_motivi_perso').select('chiave,etichetta'),
  ])
  if (d.error || f.error) return { righe: [], oggi, errore: 'Dati non disponibili in questo momento' }
  const fasi = (f.data ?? []) as unknown as Fase[]
  const motivi = new Map((m.data ?? []).map(x => [x.chiave as string, x.etichetta as string]))
  const righe: RigaGrowth[] = []
  for (const r of d.data ?? []) {
    const sezione = sezioneDi(fasi, r.stage as string)
    if (!sezione) continue
    const o = (r.lead_origine ?? {}) as Record<string, unknown>
    const campagna = typeof o.campagna === 'string' && o.campagna.trim() ? o.campagna.trim() : SENZA_CAMPAGNA
    const fat = fatturatoDichiarato(o)
    const mp = typeof r.motivo_perso === 'string' && r.motivo_perso ? r.motivo_perso : null
    righe.push({
      id: r.id as string,
      azienda: String(r.company_name ?? '').trim() || 'Senza nome',
      sezione,
      arrivo: r.created_at ? giornoEOraRoma(Date.parse(r.created_at as string)).giorno : null,
      campagna,
      piattaforma: typeof o.piattaforma === 'string' && o.piattaforma ? o.piattaforma : null,
      fatturato: fat?.corta ?? null,
      fatturatoRango: fat?.rango ?? null,
      motivo: sezione === 'persi' && mp ? motivi.get(mp) ?? mp : null,
    })
  }
  return { righe, oggi }
}
