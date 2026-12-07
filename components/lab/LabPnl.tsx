import Link from '@/components/lab/LabLink'
import LabMiniChart, { LabMiniColumns, type MiniGroup } from '@/components/lab/LabMiniChart'
import { economicMoney as money } from '@/lib/lab-economics-report'
import { monthLabel } from '@/lib/pl'
import type { Cap, Hypothetical, Pnl } from '@/lib/lab-pnl'

const Fig = ({ label, value, tone, hint }: { label: string; value: string; tone?: 'error' | 'warning' | 'success'; hint?: string }) => (
  <div className="min-w-0 rounded-xl bg-surface-hover p-3">
    <dt className="text-2xs leading-4 text-text-secondary">{label}</dt>
    <dd className={`mt-1 text-lg font-semibold tabular-nums ${tone === 'error' ? 'text-error' : tone === 'warning' ? 'text-warning' : tone === 'success' ? 'text-success' : 'text-text-primary'}`}>{value}</dd>
    {hint && <p className="mt-1 text-2xs text-text-tertiary">{hint}</p>}
  </div>
)
const Section = ({ id, title, lead, children }: { id: string; title: string; lead: string; children: React.ReactNode }) => (
  <section id={id} aria-labelledby={`${id}-t`} className="scroll-mt-6 space-y-4 rounded-2xl border border-border bg-surface p-4 sm:p-5">
    <header><h2 id={`${id}-t`} className="text-base font-semibold text-text-primary">{title}</h2><p className="mt-1 text-2xs text-text-secondary">{lead}</p></header>
    {children}
  </section>
)

export function PnlEffective({ pnl, month, bankLink }: { pnl: Pnl & { upTo: string; unresolved: number }; month: string; bankLink: (tx: Pnl['inByArea'][number]['txs'][number]) => string }) {
  const empty = pnl.count === 0
  const open = pnl.inByArea.find(a => a.area === 'da_attribuire')
  const after = pnl.net - pnl.partnerPaid
  return (
    <Section id="pl-effettivo" title={`P/L effettivo · ${monthLabel(month)}`} lead={`Solo movimenti bancari reali fino al ${pnl.upTo}: si aggiorna a ogni entrata o uscita registrata in banca. Giroconti e finanziamenti non sono né ricavi né costi; i bonifici ai soci sono compenso, non spesa.`}>
      {empty ? <p role="status" className="rounded-xl bg-warning-dim p-3 text-sm text-warning">n/d · nessun movimento bancario registrato nel mese: il P/L non si calcola, non vale zero.</p> : <>
        <dl className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <Fig label="Entrate" value={money(pnl.incoming)} tone="success" />
          <Fig label="Uscite" value={money(pnl.outgoing)} />
          <Fig label="Netto prima dei compensi" value={money(pnl.net)} tone={pnl.net < 0 ? 'error' : undefined} hint="Entrate − uscite operative" />
          <Fig label="Compensi soci già pagati" value={money(pnl.partnerPaid)} hint="Bonifici ai soci già in banca" />
          <Fig label="Netto dopo i compensi" value={money(after)} tone={after < 0 ? 'error' : 'success'} hint={after < 0 ? 'Cassa in perdita nel mese' : undefined} />
        </dl>
        <div className="grid gap-3 lg:grid-cols-3">
          <LabMiniChart title="Entrate per tipo" groups={[{ bars: pnl.inByKind.map(g => ({ label: `${g.label} · ${g.count}`, value: g.amount, tone: 'success' as const })) }]} />
          <LabMiniChart title="Uscite per tipo" groups={[{ bars: pnl.outByKind.map(g => ({ label: `${g.label} · ${g.count}`, value: g.amount, tone: 'error' as const })) }]} />
          <LabMiniChart title="Entrate per area" note="L’area viene dalla riga ricavo collegata all’incasso, o dalla fattura. Senza collegamento resta da attribuire." groups={[{ bars: pnl.inByArea.map(g => ({ label: g.label, value: g.amount, tone: g.area === 'growth' ? 'success' as const : g.area === 'digital' ? 'info' as const : g.area === 'misto' ? 'accent' as const : 'warning' as const })) }]} />
        </div>
        {open && open.amount > 0 && <details className="rounded-xl border border-border bg-surface-hover p-3" open>
          <summary className="cursor-pointer py-1 text-sm font-medium text-warning">{money(open.amount)} di entrate da attribuire · {open.txs.length} movimenti</summary>
          <p className="mt-2 text-2xs text-text-secondary">Non entrano nei compensi finché non sono collegati a una fattura o a una riga ricavo (cliente → progetto → fattura → banca). Il collegamento si fa dal movimento.</p>
          <ul className="mt-2 space-y-1">{open.txs.slice(0, 12).map(t => <li key={t.id}><Link href={bankLink(t)} className="inline-flex min-h-11 items-center gap-2 text-2xs text-gold-text underline">{t.booked_on} · {money(t.amount)} · {t.counterparty || t.description.slice(0, 40)}</Link></li>)}</ul>
          {open.txs.length > 12 && <p className="text-2xs text-text-tertiary">… e altri {open.txs.length - 12} nella banca del mese.</p>}
        </details>}
        {pnl.unresolved > 0 && <p className="text-sm text-warning">{pnl.unresolved} lati di giroconto senza coppia completa: raccordo da verificare, i flussi potrebbero includere trasferimenti interni.</p>}
        {pnl.financing !== 0 && <p className="text-2xs text-text-secondary">Finanziamenti nel mese, esclusi dal netto: {money(pnl.financing)}.</p>}
      </>}
    </Section>
  )
}

export function PnlHypothetical({ hyp, pnl, month, current }: { hyp: Hypothetical; pnl: Pnl; month: string; current: boolean }) {
  if (!hyp.used) return <Section id="pl-ipotetico" title="P/L ipotetico" lead="Previsione dalla media dei mesi precedenti."><p role="status" className="rounded-xl bg-warning-dim p-3 text-sm text-warning">n/d · nei {hyp.wanted} mesi che precedono {monthLabel(month)} non ci sono movimenti bancari: nessuna media da proiettare.</p></Section>
  const expIn = current && pnl.count ? Math.max(pnl.incoming, hyp.avgIn!) : hyp.avgIn!, expOut = current && pnl.count ? Math.max(pnl.outgoing, hyp.avgOut!) : hyp.avgOut!
  const gap = pnl.count ? Math.round((pnl.net - hyp.avgNet!) * 100) / 100 : null
  return (
    <Section id="pl-ipotetico" title="P/L ipotetico · mese tipico" lead={`Media dei ${hyp.used} mesi con movimenti su ${hyp.wanted} che precedono ${monthLabel(month)}. È una stima dal passato, non un dato: un mese senza movimenti non entra nella media e non vale zero.`}>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Fig label="Entrate medie" value={money(hyp.avgIn)} />
        <Fig label="Uscite medie" value={money(hyp.avgOut)} />
        <Fig label="Netto medio" value={money(hyp.avgNet)} tone={hyp.avgNet! < 0 ? 'error' : 'success'} hint={`Da ${money(hyp.minNet)} a ${money(hyp.maxNet)} nei mesi osservati`} />
        <Fig label={current ? 'Atteso a fine mese' : 'Effettivo contro tipico'} value={current ? money(Math.round((expIn - expOut) * 100) / 100) : gap == null ? 'n/d' : money(gap)} tone={current ? (expIn - expOut < 0 ? 'error' : undefined) : gap != null && gap < 0 ? 'warning' : undefined}
          hint={current ? `Entrate ≥ ${money(expIn)} · uscite ≥ ${money(expOut)}: il maggiore tra finora e media` : gap == null ? undefined : gap < 0 ? 'Sotto il mese tipico' : 'Sopra il mese tipico'} />
      </dl>
      <LabMiniColumns title="Entrate e uscite dei mesi osservati" series={[{ label: 'Entrate', tone: 'success' }, { label: 'Uscite', tone: 'error' }]}
        points={hyp.series.map(s => ({ label: monthLabel(s.month).slice(0, 3), title: monthLabel(s.month), values: [s.incoming, s.outgoing] }))} note="Un trattino è un mese senza movimenti bancari." />
      <div className="grid gap-3 lg:grid-cols-2">
        <LabMiniChart title="Entrate medie per tipo" groups={[{ bars: hyp.inByKind.map(g => ({ label: g.label, value: g.avg, tone: 'success' as const })) }]} />
        <LabMiniChart title="Uscite medie per tipo" groups={[{ bars: hyp.outByKind.map(g => ({ label: g.label, value: g.avg, tone: 'error' as const })) }]} />
      </div>
    </Section>
  )
}

export function PartnerCapPanel({ cap, known }: { cap: Cap | null; known: boolean }) {
  if (!cap || !known) return <section className="rounded-2xl border border-border bg-surface p-4"><h3 className="text-sm font-semibold text-text-primary">Spartizione proposta · cassa protetta</h3><p role="status" className="mt-2 text-2xs text-warning">n/d · i compensi teorici non sono tutti calcolabili (fonti incomplete): nessuna proposta, non vale zero.</p></section>
  const tone = cap.status === 'pieno' ? 'text-success' : cap.status === 'ridotto' ? 'text-warning' : 'text-error'
  return (
    <section aria-labelledby="cap-t" className="space-y-3 rounded-2xl border border-border bg-surface p-4 sm:p-5">
      <header>
        <h3 id="cap-t" className="text-base font-semibold text-text-primary">Spartizione proposta · cassa protetta</h3>
        <p className={`mt-1 text-sm font-medium ${tone}`}>{cap.status === 'pieno' ? 'Il compenso pieno sta nel netto: si può erogare per intero.' : cap.status === 'ridotto' ? 'Il netto non copre il compenso pieno: si propone una quota ridotta, uguale per tutti in proporzione.' : 'Nessuna erogazione sostenibile questo mese.'}</p>
      </header>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Fig label="Compensi teorici (da incassi)" value={money(cap.theoretical)} />
        <Fig label="Netto del mese" value={money(cap.net)} tone={cap.net < 0 ? 'error' : undefined} />
        <Fig label="Riserva di previsione" value={money(cap.reserve)} hint="Copre un mese medio in perdita" />
        <Fig label="Erogabile ora" value={money(cap.proposed)} tone={cap.status === 'pieno' ? 'success' : 'warning'} hint={cap.alreadyPaid ? `Già pagati ${money(cap.alreadyPaid)}` : undefined} />
        <Fig label="Trattenuto, resta dovuto" value={money(cap.withheld)} hint="Si recupera nei mesi con netto capiente" />
      </dl>
      <div className="overflow-x-auto"><table className="w-full min-w-[28rem] text-left text-sm"><thead><tr className="text-2xs text-text-secondary"><th className="py-2 pr-3 font-medium">Socio</th><th className="px-3 font-medium">Teorico</th><th className="px-3 font-medium">Proposto</th><th className="pl-3 font-medium">Trattenuto</th></tr></thead>
        <tbody>{cap.rows.map(r => <tr key={r.name} className="border-t border-border"><th className="py-2 pr-3 font-normal text-text-primary">{r.name}</th><td className="px-3 tabular-nums">{money(r.theoretical)}</td><td className="px-3 font-semibold tabular-nums text-text-primary">{money(r.proposed)}</td><td className="pl-3 tabular-nums text-text-secondary">{money(r.withheld)}</td></tr>)}</tbody></table></div>
      <p className="text-2xs text-text-secondary">Dopo l’erogazione proposta il netto del mese resta {money(cap.netAfter)}{cap.netAfter >= 0 ? ': mai in negativo' : ''}. Regola: erogabile = min(compenso residuo, netto − già pagato − riserva), riduzione uguale per tutti in proporzione al loro teorico.</p>
      {cap.reasons.length > 0 && <ul className="space-y-1 text-2xs text-warning">{cap.reasons.map(r => <li key={r}>{r}</li>)}</ul>}
    </section>
  )
}
