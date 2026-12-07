import type { ReactNode } from 'react'
import Link from '@/components/lab/LabLink'
import LabChart from '@/components/lab/LabChart'
import type { ChartRow } from '@/lib/lab-chart'
import { sumKnown, type ExternalRow, type Extra, type PayRow, type PersonTaxes, type TaxMonth } from '@/lib/lab-resources-analytics'
import { eur2 } from '@/lib/money'

/* §563 — l'area Analytics di Risorse & tasse: interni, esterni, tasse (pagate e da pagare), tredicesima e
   quattordicesima. Ogni tabella è ordinabile dall'intestazione e le righe sono quelle che si scaricano in Excel. */
export type AnalyticsArea = 'interni' | 'esterni' | 'tasse' | 'tredicesime'
export const AREAS: Record<AnalyticsArea, string> = { interni: 'Interni', esterni: 'Esterni', tasse: 'Tasse e versamenti', tredicesime: '13ª e 14ª' }
const money = (n: number | null | undefined) => n == null ? 'n/d' : eur2(n)
const th = 'whitespace-nowrap px-3 py-2 text-left text-2xs font-semibold text-text-secondary'
const td = 'whitespace-nowrap px-3 py-2 text-sm tabular-nums text-text-primary'

type Col<T> = { key: string; label: string; value: (r: T) => string | number | null; text?: (r: T) => ReactNode; align?: 'right' }
function Table<T>({ rows, cols, sort, desc, href, empty, foot }: { rows: T[]; cols: Col<T>[]; sort: string; desc: boolean; href: (key: string, desc: boolean) => string; empty: string; foot?: (string | null)[] }) {
  const col = cols.find(c => c.key === sort) ?? cols[0]
  const ordered = [...rows].sort((a, b) => { const x = col.value(a), y = col.value(b); const c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x ?? '').localeCompare(String(y ?? ''), 'it', { numeric: true }); return desc ? -c : c })
  if (!rows.length) return <p className="rounded-xl border border-border bg-surface p-4 text-sm text-text-secondary">{empty}</p>
  return <div className="overflow-x-auto rounded-2xl border border-border bg-surface"><table className="min-w-full divide-y divide-border">
    <thead><tr>{cols.map(c => <th key={c.key} scope="col" aria-sort={c.key === col.key ? (desc ? 'descending' : 'ascending') : undefined} className={`${th} ${c.align === 'right' ? 'text-right' : ''}`}>
      <Link href={href(c.key, c.key === col.key ? !desc : false)} className="inline-flex min-h-9 items-center gap-1 hover:text-text-primary">{c.label}{c.key === col.key ? (desc ? ' ↓' : ' ↑') : ''}</Link></th>)}</tr></thead>
    <tbody className="divide-y divide-border">{ordered.map((r, i) => <tr key={i} className="hover:bg-surface-hover">{cols.map(c => <td key={c.key} className={`${td} ${c.align === 'right' ? 'text-right' : ''}`}>{c.text ? c.text(r) : c.value(r) ?? 'n/d'}</td>)}</tr>)}</tbody>
    {foot && <tfoot><tr className="border-t-2 border-border-strong bg-surface-hover">{foot.map((f, i) => <td key={i} className={`${td} font-semibold ${cols[i]?.align === 'right' ? 'text-right' : ''}`}>{f ?? ''}</td>)}</tr></tfoot>}
  </table></div>
}
const Tile = ({ label, value, sub }: { label: string; value: string; sub: string }) => <div className="rounded-xl border border-border bg-surface p-4"><dt className="text-2xs font-semibold text-text-secondary">{label}</dt><dd className="mt-1 text-xl font-bold tabular-nums text-text-primary">{value}</dd><dd className="mt-1 text-2xs text-text-secondary">{sub}</dd></div>
const STATE = { pagato: 'Pagato', da_pagare: 'Da pagare', non_in_f24: 'F24 non ancora fatto' } as const

export default function LabResourcesAnalytics({ area, rows, months, persons, extras, external, sort, desc, year, today, href }: {
  area: AnalyticsArea; rows: PayRow[]; months: TaxMonth[]; persons: PersonTaxes[]; extras: Extra[]; external: ExternalRow[]
  sort: string; desc: boolean; year: string; today: string; href: (patch: Record<string, string>) => string
}) {
  const sorter = (key: string, d: boolean) => href({ ordina: key, ordine: d ? 'desc' : 'asc' })
  const tot = (k: keyof PayRow) => sumKnown(rows.map(r => r[k] as number | null))

  if (area === 'interni') {
    const chartRows: ChartRow[] = [
      ...Array.from(new Set(rows.map(r => r.month))).sort().map(m => { const s = rows.filter(r => r.month === m); return { id: `t-${m}`, label: m, group: 'Tutti i dipendenti', date: `${m}-01`, values: { gross: sumKnown(s.map(r => r.gross)), net: sumKnown(s.map(r => r.net)), irpef: sumKnown(s.map(r => r.irpef)), employee: sumKnown(s.map(r => r.employee)) } } }),
      ...rows.map(r => ({ id: `${r.personId}-${r.month}`, label: `${r.person} · ${r.month}`, group: r.person, date: `${r.month}-01`, values: { gross: r.gross, net: r.net, irpef: r.irpef, employee: r.employee } })),
    ]
    const byPerson = Array.from(new Set(rows.map(r => r.personId))).map(id => { const s = rows.filter(r => r.personId === id); return { person: s[0].person, n: s.length, gross: sumKnown(s.map(r => r.gross)), net: sumKnown(s.map(r => r.net)), irpef: sumKnown(s.map(r => r.irpef)), employee: sumKnown(s.map(r => r.employee)), p14: sumKnown(s.map(r => r.fourteenth)), p13: sumKnown(s.map(r => r.thirteenth)), tfr: sumKnown(s.map(r => r.tfr)), employer: sumKnown(s.map(r => r.employer)) } })
    return <div className="space-y-4">
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4"><Tile label="Lordo erogato" value={money(tot('gross'))} sub={`${rows.length} cedolini · ${byPerson.length} persone`} /><Tile label="Netto pagato" value={money(tot('net'))} sub="Da cedolino, bonifico in banca a parte" /><Tile label="IRPEF trattenuta" value={money(tot('irpef'))} sub="Versata con l’F24 del mese dopo" /><Tile label="Contributi dei dipendenti" value={money(tot('employee'))} sub="Quota a carico azienda: n/d senza il prospetto dello studio" /></dl>
      <LabChart chartId="analisi" key={`interni-${year}`} title="Interni · lordo, netto e tasse per mese" note="Dai cedolini registrati. «Tutti i dipendenti» è la somma del mese; scegli una persona per il suo andamento. Il costo azienda non è in questo grafico: i contributi a carico azienda non sono sui cedolini." context={`Dipendenti e assimilati · osservazione ${today}`} initialType="line" singleGroup groupLabel="Persona" initialGroup="Tutti i dipendenti"
        series={[{ key: 'gross', label: 'Lordo' }, { key: 'net', label: 'Netto' }, { key: 'irpef', label: 'IRPEF' }, { key: 'employee', label: 'Contributi dipendente' }]} rows={chartRows} />
      <h3 className="text-sm font-semibold text-text-primary">Per persona</h3>
      <Table rows={byPerson} sort={sort} desc={desc} href={sorter} empty="Nessun cedolino per questa selezione." cols={[
        { key: 'person', label: 'Persona', value: r => r.person }, { key: 'n', label: 'Cedolini', value: r => r.n, align: 'right' }, { key: 'gross', label: 'Lordo', value: r => r.gross, text: r => money(r.gross), align: 'right' }, { key: 'net', label: 'Netto', value: r => r.net, text: r => money(r.net), align: 'right' },
        { key: 'irpef', label: 'IRPEF', value: r => r.irpef, text: r => money(r.irpef), align: 'right' }, { key: 'employee', label: 'Contributi dip.', value: r => r.employee, text: r => money(r.employee), align: 'right' }, { key: 'p14', label: '14ª', value: r => r.p14, text: r => money(r.p14), align: 'right' }, { key: 'p13', label: '13ª', value: r => r.p13, text: r => money(r.p13), align: 'right' }, { key: 'tfr', label: 'TFR maturato', value: r => r.tfr, text: r => money(r.tfr), align: 'right' }, { key: 'employer', label: 'INPS azienda', value: r => r.employer, text: r => money(r.employer), align: 'right' }]}
        foot={['Totale', String(rows.length), money(tot('gross')), money(tot('net')), money(tot('irpef')), money(tot('employee')), money(tot('fourteenth')), money(tot('thirteenth')), money(tot('tfr')), money(tot('employer'))]} />
    </div>
  }

  if (area === 'tasse') {
    const paid = months.filter(m => m.state === 'pagato'), open = months.filter(m => m.state !== 'pagato')
    const sumM = (xs: TaxMonth[], f: (m: TaxMonth) => number | null) => sumKnown(xs.map(f))
    const chartRows: ChartRow[] = months.map(m => ({ id: m.month, label: m.month, date: `${m.month}-01`, values: { irpef: m.irpefF24, inps: m.inpsF24, credits: m.creditsF24, employer: m.employerDerived, total: m.f24Total } }))
    return <div className="space-y-4">
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4"><Tile label="Versato con gli F24" value={money(sumM(paid, m => m.f24Total))} sub={`${paid.length} mesi di competenza · pagati in banca`} /><Tile label="Da versare" value={open.length ? money(sumM(open, m => (m.irpefPayslips ?? 0) + (m.employeePayslips ?? 0))) : money(0)} sub={open.length ? `${open.length} mesi non versati: solo IRPEF e contributi dei dipendenti, la quota azienda è n/d` : 'Nessun versamento in sospeso'} /><Tile label="Ritenute IRPEF" value={money(sumM(months, m => m.irpefF24))} sub="Codice 1001, dai modelli" /><Tile label="INPS (F24)" value={money(sumM(months, m => m.inpsF24))} sub={`di cui quota azienda ricavata ${money(sumM(months, m => m.employerDerived))}`} /></dl>
      <LabChart chartId="analisi" key={`tasse-${year}`} title="Tasse versate per mese di competenza" note="Dai modelli F24. «Quota azienda ricavata» = INPS dell’F24 meno i contributi trattenuti ai dipendenti: è aggregata, per persona resta n/d. I crediti compensati riducono il versamento." context={`F24 dei dipendenti · osservazione ${today}`} initialType="line"
        series={[{ key: 'total', label: 'Totale F24' }, { key: 'irpef', label: 'Ritenute IRPEF' }, { key: 'inps', label: 'INPS' }, { key: 'employer', label: 'Quota azienda (ricavata)' }, { key: 'credits', label: 'Crediti compensati' }]} rows={chartRows} />
      <h3 className="text-sm font-semibold text-text-primary">Per mese di competenza</h3>
      <Table rows={months} sort={sort === 'month' || !sort ? 'month' : sort} desc={desc} href={sorter} empty="Nessun mese per questa selezione." cols={[
        { key: 'month', label: 'Competenza', value: m => m.month }, { key: 'irpefPayslips', label: 'IRPEF cedolini', value: m => m.irpefPayslips, text: m => money(m.irpefPayslips), align: 'right' }, { key: 'irpefF24', label: 'Ritenute F24', value: m => m.irpefF24, text: m => money(m.irpefF24), align: 'right' },
        { key: 'creditsF24', label: 'Crediti', value: m => m.creditsF24, text: m => money(m.creditsF24), align: 'right' }, { key: 'inpsF24', label: 'INPS F24', value: m => m.inpsF24, text: m => money(m.inpsF24), align: 'right' }, { key: 'employeePayslips', label: 'Contr. dipendenti', value: m => m.employeePayslips, text: m => money(m.employeePayslips), align: 'right' },
        { key: 'employerDerived', label: 'Quota azienda', value: m => m.employerDerived, text: m => money(m.employerDerived), align: 'right' }, { key: 'f24Total', label: 'Totale F24', value: m => m.f24Total, text: m => money(m.f24Total), align: 'right' }, { key: 'due', label: 'Scadenza', value: m => m.due }, { key: 'paidOn', label: 'Pagato il', value: m => m.paidOn ?? '' , text: m => m.paidOn ?? '—' },
        { key: 'state', label: 'Stato', value: m => m.state, text: m => STATE[m.state] }]} />
      <h3 className="text-sm font-semibold text-text-primary">Per dipendente · trattenuto, versato e da versare</h3>
      <Table rows={persons} sort="person" desc={false} href={() => href({})} empty="Nessun dipendente." cols={[
        { key: 'person', label: 'Persona', value: p => p.person }, { key: 'irpef', label: 'IRPEF trattenuta', value: p => p.irpef, text: p => money(p.irpef), align: 'right' }, { key: 'employee', label: 'Contributi dip.', value: p => p.employee, text: p => money(p.employee), align: 'right' },
        { key: 'paidIrpef', label: 'IRPEF versata', value: p => p.paidIrpef, text: p => money(p.paidIrpef), align: 'right' }, { key: 'paidEmployee', label: 'Contributi versati', value: p => p.paidEmployee, text: p => money(p.paidEmployee), align: 'right' },
        { key: 'dueIrpef', label: 'IRPEF da versare', value: p => p.dueIrpef, text: p => money(p.dueIrpef), align: 'right' }, { key: 'dueEmployee', label: 'Contributi da versare', value: p => p.dueEmployee, text: p => money(p.dueEmployee), align: 'right' }, { key: 'monthsDue', label: 'Mesi da versare', value: p => p.monthsDue, align: 'right' }]} />
      <p className="text-2xs text-text-secondary">Il versamento di un mese riguarda tutti i dipendenti insieme: per persona si mostra la parte trattenuta nel cedolino, che è la sola attribuibile con certezza. Per novembre il cedolino non c’è ancora: l’F24 del 16/12 si potrà riscontrare quando lo studio paghe lo consegna.</p>
    </div>
  }

  if (area === 'tredicesime') {
    const chartRows: ChartRow[] = extras.map(e => ({ id: e.personId, label: e.person, values: { p14: e.paid14, a14: e.accrued14, p13: e.paid13, a13: e.accrued13 } }))
    return <div className="space-y-4">
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4"><Tile label="14ª erogata" value={money(sumKnown(extras.map(e => e.paid14)))} sub={`Nei cedolini ${year}`} /><Tile label="14ª maturata · stima" value={money(sumKnown(extras.map(e => e.accrued14)))} sub="RAL ÷ mensilità × mesi di rapporto" /><Tile label="13ª erogata" value={money(sumKnown(extras.map(e => e.paid13)))} sub={`Nei cedolini ${year}`} /><Tile label="13ª da erogare · stima" value={money(sumKnown(extras.map(e => e.open13)))} sub="Maturata meno erogata: di norma a dicembre" /></dl>
      <LabChart chartId="analisi" key={`extra-${year}`} title={`Tredicesima e quattordicesima ${year}`} note="Erogato = voci dei cedolini. Maturato = stima da RAL, numero di mensilità e mesi di rapporto: non è il valore del cedolino e va confermato dallo studio paghe. Chi ha 12 mensilità non matura né 13ª né 14ª." context={`Dipendenti · osservazione ${today}`}
        series={[{ key: 'p14', label: '14ª erogata' }, { key: 'a14', label: '14ª maturata (stima)' }, { key: 'p13', label: '13ª erogata' }, { key: 'a13', label: '13ª maturata (stima)' }]} rows={chartRows} />
      <Table rows={extras} sort={sort} desc={desc} href={sorter} empty="Nessun dipendente." cols={[
        { key: 'person', label: 'Persona', value: e => e.person }, { key: 'months', label: 'Mensilità', value: e => e.months, align: 'right' }, { key: 'gross', label: 'RAL', value: e => e.gross, text: e => money(e.gross), align: 'right' },
        { key: 'paid14', label: '14ª erogata', value: e => e.paid14, text: e => money(e.paid14), align: 'right' }, { key: 'accrued14', label: '14ª maturata (stima)', value: e => e.accrued14, text: e => money(e.accrued14), align: 'right' }, { key: 'open14', label: '14ª residua', value: e => e.open14, text: e => money(e.open14), align: 'right' },
        { key: 'paid13', label: '13ª erogata', value: e => e.paid13, text: e => money(e.paid13), align: 'right' }, { key: 'accrued13', label: '13ª maturata (stima)', value: e => e.accrued13, text: e => money(e.accrued13), align: 'right' }, { key: 'open13', label: '13ª da erogare', value: e => e.open13, text: e => money(e.open13), align: 'right' }]} />
      <p className="text-2xs text-text-secondary">Sui cedolini la quattordicesima compare come voce mensile (rateo); la tredicesima non compare ancora. «Residua» positiva = ancora da erogare; se è negativa la stima è più bassa di quanto erogato e va riverificata.</p>
    </div>
  }

  const persons2 = Array.from(new Set(external.map(e => e.personId))).map(id => { const s = external.filter(e => e.personId === id); return { person: s[0].person, n: s.length, taxable: sumKnown(s.map(e => e.taxable)), withholding: sumKnown(s.map(e => e.withholding)), toPay: sumKnown(s.map(e => e.toPay)), paid: sumKnown(s.map(e => e.paid)), open: sumKnown(s.map(e => e.open)) } })
  const chartRows: ChartRow[] = [
    ...Array.from(new Set(external.map(e => e.month))).sort().map(m => { const s = external.filter(e => e.month === m); return { id: `t-${m}`, label: m, group: 'Tutti i professionisti', date: `${m}-01`, values: { taxable: sumKnown(s.map(e => e.taxable)), toPay: sumKnown(s.map(e => e.toPay)), paid: sumKnown(s.map(e => e.paid)), open: sumKnown(s.map(e => e.open)) } } }),
    ...external.map(e => ({ id: e.invoiceId, label: `${e.person} · ${e.number}`, group: e.person, date: e.issuedOn, values: { taxable: e.taxable, toPay: e.toPay, paid: e.paid, open: e.open } })),
  ]
  return <div className="space-y-4">
    <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4"><Tile label="Fatturato dai professionisti" value={money(sumKnown(external.map(e => e.taxable)))} sub={`${external.length} fatture · imponibile`} /><Tile label="Da pagare in tutto" value={money(sumKnown(external.map(e => e.toPay)))} sub="Lordo meno ritenuta" /><Tile label="Pagato in banca" value={money(sumKnown(external.map(e => e.paid)))} sub="Quote dei raccordi" /><Tile label="Ancora da pagare" value={money(sumKnown(external.map(e => e.open)))} sub={`${external.filter(e => e.status !== 'pagata').length} fatture aperte`} /></dl>
    <LabChart chartId="analisi" key={`esterni-${year}`} title="Esterni · fatture dei professionisti e pagamenti" note="Dalle fatture ricevute dei professionisti e dai raccordi con la banca. «Da pagare» è il lordo meno l’eventuale ritenuta; «Pagato» sono le quote in banca." context={`Professionisti · osservazione ${today}`} initialType="line" singleGroup groupLabel="Professionista" initialGroup="Tutti i professionisti"
      series={[{ key: 'taxable', label: 'Imponibile' }, { key: 'toPay', label: 'Da pagare' }, { key: 'paid', label: 'Pagato in banca' }, { key: 'open', label: 'Residuo' }]} rows={chartRows} />
    <h3 className="text-sm font-semibold text-text-primary">Per professionista</h3>
    <Table rows={persons2} sort="person" desc={false} href={() => href({})} empty="Nessun professionista." cols={[
      { key: 'person', label: 'Professionista', value: p => p.person }, { key: 'n', label: 'Fatture', value: p => p.n, align: 'right' }, { key: 'taxable', label: 'Imponibile', value: p => p.taxable, text: p => money(p.taxable), align: 'right' }, { key: 'withholding', label: 'Ritenute', value: p => p.withholding, text: p => money(p.withholding), align: 'right' },
      { key: 'toPay', label: 'Da pagare', value: p => p.toPay, text: p => money(p.toPay), align: 'right' }, { key: 'paid', label: 'Pagato', value: p => p.paid, text: p => money(p.paid), align: 'right' }, { key: 'open', label: 'Residuo', value: p => p.open, text: p => money(p.open), align: 'right' }]} />
    <h3 className="text-sm font-semibold text-text-primary">Fatture</h3>
    <Table rows={external} sort={sort} desc={desc} href={sorter} empty="Nessuna fattura per questa selezione." cols={[
      { key: 'person', label: 'Professionista', value: e => e.person }, { key: 'number', label: 'Fattura', value: e => e.number, text: e => e.number }, { key: 'issuedOn', label: 'Emessa il', value: e => e.issuedOn }, { key: 'taxable', label: 'Imponibile', value: e => e.taxable, text: e => money(e.taxable), align: 'right' },
      { key: 'withholding', label: 'Ritenuta', value: e => e.withholding, text: e => money(e.withholding), align: 'right' }, { key: 'toPay', label: 'Da pagare', value: e => e.toPay, text: e => money(e.toPay), align: 'right' }, { key: 'paid', label: 'Pagato', value: e => e.paid, text: e => money(e.paid), align: 'right' },
      { key: 'status', label: 'Stato', value: e => e.status, text: e => e.status === 'pagata' ? 'Pagata' : e.status === 'parziale' ? 'Pagata in parte' : 'Da pagare' },
      { key: 'invoiceId', label: 'Documento', value: e => Number(e.pdf), text: e => <span className="flex gap-3"><Link className="text-gold-text underline" href={`/economics/fatturazione?documento=${encodeURIComponent(e.invoiceId)}`}>Apri</Link>{e.pdf ? <a className="text-gold-text underline" href={`/api/invoices/${encodeURIComponent(e.invoiceId)}/download?scarica=1`}>Scarica</a> : <span className="text-text-tertiary">solo XML</span>}</span> }]} />
  </div>
}
