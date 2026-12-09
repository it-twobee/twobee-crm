import { CONTRACTS, payslipViews, tfrLedger, type ContractKind, type Payslip } from '@/lib/payroll'
import { rowToParams, rowToPayslip, rowToPerson, rowToTfrMovement } from '@/lib/payroll-map'
import { maturatiAl, type Maturati } from '@/lib/payroll-periodo'
import { resourceGroup, type ResourceRow } from '@/lib/lab-resources'
import { oneriDatore } from '@/lib/lab-oneri-datore'

/**
 * §577 — La scheda di una risorsa: quanto costa, che cosa le arriva, che cosa va allo Stato, che cosa matura.
 *
 * Tutto dal registro cedolini (`hr_payslips`) e dai ratei del motore paghe: nessun numero nuovo, solo messo in
 * fila per chi non è del mestiere. Un importo che il registro non ha è `null` (n/d), mai zero.
 */
const r2 = (n: number) => Math.round(n * 100) / 100
const ym = (v: string) => v.slice(0, 7)

export type Importo = number | null
export type Colonna = {
  lordo: Importo; netto: Importo; irpef: Importo; addizionali: Importo; contributiDip: Importo
  contributiAzienda: Importo; inail: Importo; tfr: Importo; tredicesima: Importo; quattordicesima: Importo
  /** costo aziendale: competenze + oneri datore + INAIL + TFR */
  costo: Importo; costoStimato: boolean
  /** i contributi azienda non sono sul cedolino: ricavati dal DM10 dell'F24 del mese (§579) */
  oneriRicavati: boolean
}
export type Scheda = {
  stato: 'ok' | 'senza_cedolino' | 'piu_cedolini' | 'non_dipendente'
  nota: string
  mese: Colonna
  /** da gennaio al mese guardato */
  anno: Colonna
  anniCedolini: number
  maturati: Maturati | null
  tfr: { maturatoTotale: number; inAzienda: number; alFondo: number; liquidato: number } | null
}

const vuota = (): Colonna => ({ lordo: null, netto: null, irpef: null, addizionali: null, contributiDip: null, contributiAzienda: null, inail: null, tfr: null, tredicesima: null, quattordicesima: null, costo: null, costoStimato: false, oneriRicavati: false })

function somma(slips: Payslip[], prm: ReturnType<typeof rowToParams> | null, kind: ContractKind, ricavati: Map<string, number>): Colonna {
  if (!slips.length) return vuota()
  const t = (f: (s: Payslip) => number) => r2(slips.reduce((n, s) => n + f(s), 0))
  // contributi azienda e INAIL: NULL = il consulente non li ha ancora mandati (arrivano dall'F24). Un totale parziale sarebbe un numero sbagliato.
  const nota = (f: (s: Payslip) => number | null): Importo => slips.some(s => f(s) == null) ? null : t(s => f(s) ?? 0)
  const effettivo = (s: Payslip) => s.employerContrib ?? ricavati.get(s.id) ?? null
  const viste = prm ? slips.map(s => payslipViews(s, kind, prm, s.employerContrib == null && ricavati.has(s.id) ? { amount: ricavati.get(s.id)!, documented: true } : undefined)) : null
  return {
    lordo: t(s => s.totalEarnings), netto: t(s => s.netPaid), irpef: t(s => s.irpef), addizionali: t(s => s.surcharges),
    contributiDip: t(s => s.employeeContrib), contributiAzienda: nota(effettivo), inail: nota(s => s.inail),
    tfr: t(s => s.tfrAccrued), tredicesima: t(s => s.thirteenth), quattordicesima: t(s => s.fourteenth),
    costo: viste ? r2(viste.reduce((n, v) => n + v.economic, 0)) : null,
    costoStimato: !!viste?.some(v => v.estimated),
    oneriRicavati: slips.some(s => s.employerContrib == null && ricavati.has(s.id)),
  }
}

export type FonteF24 = { people: ResourceRow[]; hrF24: ResourceRow[]; f24Lines: ResourceRow[]; f24Docs: ResourceRow[] }

export function schedaRisorsa(person: ResourceRow, slipRows: ResourceRow[], paramRows: ResourceRow[], tfrRows: ResourceRow[], month: string, f24?: FonteF24): Scheda {
  const base = { mese: vuota(), anno: vuota(), anniCedolini: 0, maturati: null, tfr: null }
  if (resourceGroup(person.contract_kind) !== 'dipendenti') return { ...base, stato: 'non_dipendente', nota: 'Non è un dipendente: il suo costo sta nelle fatture del professionista.' }
  const kind = (CONTRACTS.find(c => c.kind === person.contract_kind)?.kind ?? 'indeterminato') as ContractKind
  const own = slipRows.filter(s => s.person_id === person.id).map(rowToPayslip)
  const year = month.slice(0, 4)
  const prmRow = paramRows.find(p => String(p.year) === year)
  const prm = prmRow ? rowToParams(prmRow) : null
  const ofMonth = own.filter(s => ym(s.month) === ym(month))
  const ytd = own.filter(s => s.month.startsWith(year) && ym(s.month) <= ym(month))
  const personRow = rowToPerson(person)
  const movements = tfrRows.filter(r => r.person_id === person.id).map(rowToTfrMovement)
  const ledger = tfrLedger(personRow.id, own, movements, personRow.tfrOpening, `${ym(month)}-01`)
  // contributi azienda NULL sul cedolino: si ricavano dall'F24 del mese, se l'aliquota che ne esce è plausibile
  const ricavati = new Map<string, number>()
  if (f24) for (const m of Array.from(new Set(ytd.filter(sl => sl.employerContrib == null).map(sl => sl.month.slice(0, 7))))) {
    for (const o of oneriDatore(f24.people, slipRows, paramRows, f24.hrF24, f24.f24Lines, f24.f24Docs, `${m}-01`)) if (o.employer != null && o.personId === personRow.id) ricavati.set(o.slipId, o.employer)
  }
  const stato: Scheda['stato'] = ofMonth.length === 1 ? 'ok' : ofMonth.length ? 'piu_cedolini' : 'senza_cedolino'
  return {
    stato,
    nota: stato === 'ok' ? '' : stato === 'piu_cedolini' ? 'Più cedolini per lo stesso mese: i valori del mese non si mostrano finché non si risolve.' : 'Il cedolino di questo mese non è nel registro: caricalo da «Carica documenti».',
    mese: stato === 'ok' ? somma(ofMonth, prm, kind, ricavati) : vuota(),
    anno: somma(ytd, prm, kind, ricavati), anniCedolini: ytd.length,
    maturati: prm ? maturatiAl(personRow, own, prm, `${ym(month)}-01`, ledger) : null,
    tfr: { maturatoTotale: ledger.accruedTotal, inAzienda: ledger.inCompany, alFondo: ledger.toFund, liquidato: ledger.liquidated },
  }
}
