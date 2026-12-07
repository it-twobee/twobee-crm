import { hasLabAccess } from '@/lib/lab-guard'
import { romeToday } from '@/lib/lab-bank'
import { loadChainSources, chainForClient } from '@/lib/client-chain-load'
import EconomicAlertChips, { type EconomicAlert } from './EconomicAlertChips'
import { eur2 } from '@/lib/money'

const monthName = (m: string) => new Date(`${m.slice(0, 7)}-01T12:00:00`).toLocaleDateString('it-IT', { month: 'long', year: 'numeric' })

/** Gli unici due avvisi che entrano nell'intestazione: sono quelli che toccano i conti. Il resto sta in «Altri segnali». */
export default async function ClientEconomicAlerts({ clientId }: { clientId: string }) {
  if (!(await hasLabAccess())) return null
  const src = await loadChainSources(romeToday()).catch(() => null)
  if (!src || !src.ok) return null
  const c = chainForClient(src, clientId)
  if (!c) return null
  const items: EconomicAlert[] = []
  if (c.toIssue.length) {
    const first = c.toIssue[0]
    items.push({ kind: 'da_emettere', text: c.toIssue.length === 1
      ? `Fattura da emettere · ${monthName(first.month)}${first.amount != null ? ` · ${eur2(first.amount)}` : ''}`
      : `${c.toIssue.length} fatture da emettere · dal ${monthName(first.month)}` })
  }
  if (c.unmatched.length) {
    const w = c.unmatched.slice().sort((a, b) => b.days - a.days)[0]
    items.push({ kind: 'senza_riscontro', text: c.unmatched.length === 1
      ? `${w.number} senza riscontro in banca · da ${w.days} gg`
      : `${c.unmatched.length} fatture senza riscontro in banca · fino a ${w.days} gg` })
  }
  return items.length ? <EconomicAlertChips items={items} /> : null
}
