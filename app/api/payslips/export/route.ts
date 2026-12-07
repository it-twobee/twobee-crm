import { NextResponse } from 'next/server'
import { Uint8ArrayReader, Uint8ArrayWriter, ZipWriter } from '@zip.js/zip.js'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { isSuperAdminRaw, isAdminRole } from '@/lib/permissions'
import { getObject } from '@/lib/storage/s3'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const MAX_FILE = 300
const MAX_BYTES = 150 * 1024 * 1024
const pulisci = (s: string) => s.replace(/[\\/:*?"<>|\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').trim() || 'senza nome'

/* §520 — POST /api/payslips/export {ids} — uno ZIP con le buste scelte, una
   cartella per persona. Solo admin: la busta di un dipendente la scarica lui
   dalla propria pagina. */
export async function POST(req: Request) {
  const sb = await createClient()
  const { data: { user } } = await sb.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 })
  const { data: me } = await sb.from('profiles').select('email, app_role, role, is_active').eq('id', user.id).single()
  const admin = isSuperAdminRaw(me?.email, me?.app_role) || isAdminRole(me?.app_role)
  if (!admin || me?.is_active === false) return NextResponse.json({ error: 'Non autorizzato' }, { status: 403 })

  const body = await req.json().catch(() => null) as { ids?: unknown } | null
  const ids = Array.isArray(body?.ids) ? Array.from(new Set(body!.ids.filter((x): x is string => typeof x === 'string' && /^[0-9a-f-]{36}$/i.test(x)))) : []
  if (!ids.length) return NextResponse.json({ error: 'Nessuna busta scelta' }, { status: 400 })
  if (ids.length > MAX_FILE) return NextResponse.json({ error: `Al massimo ${MAX_FILE} buste per volta` }, { status: 400 })

  const db = createAdminClient()
  const { data: rows, error } = await db.from('payslips').select('id, profile_id, year, month, file_path, file_name').in('id', ids)
  if (error) return NextResponse.json({ error: 'Lettura non riuscita' }, { status: 502 })
  const persone = new Map<string, string>()
  const { data: profili } = await db.from('profiles').select('id, full_name, email')
    .in('id', Array.from(new Set((rows ?? []).map(r => r.profile_id as string))))
  for (const p of (profili ?? []) as { id: string; full_name: string | null; email: string | null }[]) persone.set(p.id, p.full_name || p.email || 'Senza nome')

  const zip = new ZipWriter(new Uint8ArrayWriter())
  const usati = new Set<string>()
  let totale = 0
  for (const r of (rows ?? []) as { profile_id: string; year: number; month: number; file_path: string | null; file_name: string | null }[]) {
    if (!r.file_path) continue
    let buf: Uint8Array
    try {
      const obj = await getObject(r.file_path)
      buf = new Uint8Array(await new Response(obj.body).arrayBuffer())
    } catch { continue }
    totale += buf.byteLength
    if (totale > MAX_BYTES) return NextResponse.json({ error: 'Troppi dati in una volta: scegli meno buste' }, { status: 413 })
    const ext = (r.file_name?.match(/\.[A-Za-z0-9]{2,5}$/)?.[0] ?? '.pdf').toLowerCase()
    const persona = pulisci(persone.get(r.profile_id) ?? 'Senza nome')
    const base = `${persona}/${r.year}-${String(r.month).padStart(2, '0')}`
    let nome = `${base}${ext}`
    for (let n = 2; usati.has(nome); n++) nome = `${base} (${n})${ext}`
    usati.add(nome)
    await zip.add(nome, new Uint8ArrayReader(buf))
  }
  if (!usati.size) return NextResponse.json({ error: 'Nessun file disponibile' }, { status: 404 })
  const out = await zip.close()
  return new Response(out as BodyInit, {
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': 'attachment; filename="buste-paga.zip"',
      'Cache-Control': 'private, no-store',
    },
  })
}
