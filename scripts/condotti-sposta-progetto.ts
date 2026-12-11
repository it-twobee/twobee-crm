/**
 * §585 — sposta il progetto social «Condotti & Co» dal cliente Sartoria Condotti al cliente Condotti&Co.
 * Il collegamento dell'anagrafica fiscale e l'SMM si fanno dall'app (scheda cliente → Anagrafica, Social → Clienti).
 * Dry-run di default; `--apply` scrive. Rilanciabile: se il progetto è già al suo posto non fa niente.
 *
 *   npx tsx scripts/condotti-sposta-progetto.ts            # mostra cosa farebbe
 *   npx tsx scripts/condotti-sposta-progetto.ts --apply
 */
import { readFileSync } from 'node:fs'
import { createClient } from '@supabase/supabase-js'

const env = Object.fromEntries(readFileSync('.env.local', 'utf8').split('\n').filter(l => l.includes('=') && !l.startsWith('#'))
  .map(l => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).replace(/^"|"$/g, '')]))
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY)
const APPLY = process.argv.includes('--apply')
const PROGETTO = 'a7761912-d8e7-4eaa-8c04-4e0bc9c31a89'
const DA = 'ec52640e-dd95-4e7d-abdb-2603a7bb5dfe' // Sartoria Condotti
const A = '80cb4e28-26f6-4b69-9c88-fbd1b5f643b5' // Condotti&Co.

async function main() {
  const p = await db.from('projects').select('id, name, client_id, service_type').eq('id', PROGETTO).single()
  if (p.error) throw new Error(p.error.message)
  const c = await db.from('clients').select('id, display_name').in('id', [DA, A])
  const nome = (id: string) => c.data?.find(x => x.id === id)?.display_name ?? id
  if (!c.data || c.data.length !== 2) throw new Error('I due clienti non sono quelli attesi: mi fermo')
  console.log(`Progetto: ${p.data.name}\n  oggi su: ${nome(p.data.client_id)} → ${nome(A)}`)
  if (p.data.client_id === A) { console.log('Già al suo posto.'); return }
  if (p.data.client_id !== DA) throw new Error('Il progetto non è sul cliente atteso: mi fermo')
  const t = await db.from('tasks').select('id', { count: 'exact', head: true }).eq('project_id', PROGETTO)
  const ch = await db.from('chat_channels').select('id', { count: 'exact', head: true }).eq('project_id', PROGETTO)
  console.log(`  task da riallineare: ${t.count ?? 0} · canali: ${ch.count ?? 0}`)
  if (!APPLY) { console.log('\nDry-run: niente scritto. Rilancia con --apply.'); return }
  for (const [tab, q] of [['projects', db.from('projects').update({ client_id: A }).eq('id', PROGETTO)],
    ['tasks', db.from('tasks').update({ client_id: A }).eq('project_id', PROGETTO)],
    ['chat_channels', db.from('chat_channels').update({ client_id: A }).eq('project_id', PROGETTO)]] as const) {
    const r = await q
    if (r.error) throw new Error(`${tab}: ${r.error.message}`)
    console.log(`  ${tab}: ok`)
  }
}
main().catch(e => { console.error(e.message); process.exit(1) })
