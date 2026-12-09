import { CONTRACTS, type ContractKind, type F24, type Payslip } from '@/lib/payroll'
import { rowToF24, rowToParams, rowToPayslip } from '@/lib/payroll-map'
import { splitEmployer } from '@/lib/payroll-ceiling'
import type { ResourceRow } from '@/lib/lab-resources'

/**
 * §579 — I contributi a carico azienda di una persona quando il cedolino non li porta (NULL).
 *
 * Non si lascia n/d dove un documento li spiega: il DM10 dell'F24 del mese contiene la quota di tutti, e
 * `splitEmployer` la ripartisce sull'imponibile **solo se l'aliquota che ne esce sta nella banda plausibile**
 * (24–36%). Altrimenti il modello contiene altro (conguagli, rate, sanzioni) e il numero resta n/d col motivo.
 * Il dato nel database resta NULL: questa è una lettura, non una scrittura.
 */
export type OnereDatore = { slipId: string; personId: string; month: string; employer: number | null; fonte: 'f24' | 'legge' | 'listino' | null; perche: string }

const ym = (v: unknown) => String(v ?? '').slice(0, 7)

export function oneriDatore(people: ResourceRow[], slipRows: ResourceRow[], paramRows: ResourceRow[], hrF24: ResourceRow[], f24Lines: ResourceRow[], f24Docs: ResourceRow[], month: string): OnereDatore[] {
  const kinds = new Map<string, ContractKind>(people.map(p => [String(p.id), (CONTRACTS.find(c => c.kind === p.contract_kind)?.kind ?? 'indeterminato') as ContractKind]))
  const slips: Payslip[] = slipRows.filter(s => ym(s.month) === ym(month) && kinds.has(String(s.person_id))).map(rowToPayslip)
  const raw = slipRows.filter(s => ym(s.month) === ym(month))
  const out = (s: Payslip, employer: number | null, fonte: OnereDatore['fonte'], perche: string): OnereDatore => ({ slipId: s.id, personId: s.personId, month: ym(month), employer, fonte, perche })
  const prmRow = paramRows.find(p => String(p.year) === month.slice(0, 4))
  if (!slips.length) return []
  if (!prmRow) return slips.map(s => out(s, null, null, `Mancano i parametri paghe del ${month.slice(0, 4)}.`))

  // l'F24 del personale del mese: il riepilogo `hr_f24` se ha l'INPS, altrimenti le righe INPS del modello con quel periodo
  const head = hrF24.find(h => ym(h.month) === ym(month))
  let f24: F24 | null = head ? rowToF24(head) : null
  if (!f24 || !(f24.inps > 0)) {
    const inps = f24Lines.filter(l => String(l.kind) === 'inps' && ym(l.period) === ym(month) && f24Docs.some(d => d.id === l.doc_id)).reduce((t, l) => t + Number(l.amount || 0), 0)
    f24 = inps > 0 ? { month: `${ym(month)}-01`, erarioGross: 0, creditOffset: 0, erarioBalance: 0, inps, inail: 0, other: 0, total: inps, paidOn: null, individualDetail: false } : null
  }
  if (!f24) return slips.map(s => out(s, null, null, 'Nessun F24 con l’INPS di questo mese.'))
  const split = splitEmployer({ slips, kinds, f24, params: rowToParams(prmRow) })
  return slips.map(s => {
    const p = split.people.find(x => x.personId === s.personId)
    if (!p) return out(s, null, null, split.why)
    // l'aliquota di listino è la sola vera supposizione: non è un dato ricavato dal documento, quindi resta n/d
    if (p.source === 'listino') return out(s, null, 'listino', split.why)
    return out(s, p.employer, p.source, p.source === 'f24' ? split.why : 'Aliquota di legge (apprendista o tirocinio).')
  }).filter(o => raw.some(r => String(r.id) === o.slipId))
}
