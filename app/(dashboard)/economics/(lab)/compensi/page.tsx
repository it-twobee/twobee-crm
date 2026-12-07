import { labViewGroup, labViewItem } from '@/components/lab/labViewStyles'
import LabPageHeader from '@/components/lab/LabPageHeader'
import LabPartnerCompensation from '@/components/lab/LabPartnerCompensation'
import LabChart from '@/components/lab/LabChart'
import LabMonthPicker from '@/components/lab/LabMonthPicker'
import { PartnerCapPanel } from '@/components/lab/LabPnl'
import Link from '@/components/lab/LabLink'
import { requireLabAdmin } from '@/lib/lab-guard'
import { loadLabEconomics } from '@/lib/lab-economics-load'
import { economicsReport, economicMoney as money } from '@/lib/lab-economics-report'
import { signEconomicsReport } from '@/lib/lab-economics-token'
import { effectivePnl, hypotheticalPnl, partnerCap } from '@/lib/lab-pnl'
import { labMonth, romeToday } from '@/lib/lab-bank'
import { monthLabel, shiftMonth } from '@/lib/pl'

export const revalidate = 0
const sum = (xs: (number | null)[]) => xs.some(x => x == null) ? null : Math.round(xs.reduce<number>((n, x) => n + (x as number), 0) * 100) / 100

export default async function LabCompensiPage({ searchParams }: { searchParams: { m?: string } }) {
  const userId = await requireLabAdmin()
  const today = romeToday(), month = labMonth(searchParams.m, shiftMonth(`${today.slice(0, 7)}-01`, -1))
  const loaded = await loadLabEconomics(month, today)
  if (!loaded.ok) return <div className="mx-auto max-w-5xl min-w-0 space-y-4 p-5"><Link className="text-gold-text underline" href="/economics">Economics</Link><h1 className="text-xl font-semibold text-text-primary">Compensi</h1><p role="alert" className="text-warning">{loaded.message}</p></div>
  const { accrual: a, input: i } = loaded
  const report = economicsReport(loaded)
  const signed = process.env.SUPABASE_SERVICE_ROLE_KEY ? signEconomicsReport(report, userId, process.env.SUPABASE_SERVICE_ROLE_KEY) : null
  const client = (id: unknown) => { const r = i.clients.find(c => c.id === id); return r ? String(r.display_name || r.company_name) : 'Cliente da attribuire' }

  // I soldi del compenso escono nel mese dopo la fatturazione: la cassa che lo regge è quella di quel mese.
  const payMonth = shiftMonth(month, 1)
  const pnl = effectivePnl(i, payMonth), hyp = hypotheticalPnl(i, payMonth, 6)
  const basis = pnl.count > 0 ? 'effettivo' : 'ipotetico'
  const net = pnl.count > 0 ? pnl.net : hyp.avgNet
  const theory = a.soci.map(p => ({ name: p.name, value: p.eligible ?? p.knownEligible }))
  const capKnown = theory.every(t => t.value != null) && net != null
  const cap = capKnown ? partnerCap({ people: theory.map(t => ({ name: t.name, theoretical: t.value as number })), net: net as number, expectedNet: hyp.avgNet, alreadyPaid: pnl.partnerPaid }) : null
  const matured = sum(a.soci.map(p => p.matured ?? p.knownMatured)), eligible = sum(a.soci.map(p => p.eligible ?? p.knownEligible))
  const outside = sum(report.otherSales.map(p => p.eligible))
  const waiting = matured != null && eligible != null ? Math.max(0, Math.round((matured - eligible) * 100) / 100) : null
  const Fig = ({ label, value, hint }: { label: string; value: string; hint?: string }) => <div className="min-w-0 rounded-xl bg-surface-hover p-3"><dt className="text-2xs leading-4 text-text-secondary">{label}</dt><dd className="mt-1 text-lg font-semibold tabular-nums text-text-primary">{value}</dd>{hint && <p className="mt-1 text-2xs text-text-tertiary">{hint}</p>}</div>

  return <div className="mx-auto min-h-full min-w-0 max-w-7xl space-y-4 break-words px-4 py-4 sm:px-6">
    <LabPageHeader section="compensi" title="Compensi soci e commerciale"><p className="text-sm text-text-secondary">Le fatture di un mese si erogano il {String(a.window.date).slice(8, 10)} del mese dopo, con gli incassi rientrati entro quel giorno.</p><p className="mt-1 text-2xs text-text-tertiary">Sola lettura · super admin · nessun bonifico disposto da qui</p></LabPageHeader>
    <LabMonthPicker month={month} action="/economics/compensi" label="Mese fatturato" />
    <nav aria-label="Sezioni della pagina" className={labViewGroup}><a className={labViewItem} href="#finestra">Finestra</a><a className={labViewItem} href="#spartizione">Spartizione proposta</a><a className={labViewItem} href="#persone">Persone</a><a className={labViewItem} href="#regole">Regole commerciale</a></nav>

    <section id="finestra" className="scroll-mt-6 space-y-3 rounded-2xl border border-border bg-surface p-4 sm:p-5">
      <h2 className="text-base font-semibold text-text-primary">Fatturato di {monthLabel(month)} · erogazione del {a.window.date}</h2>
      <p className="text-sm text-text-secondary">Entrano nell’erogazione le fatture di {monthLabel(month)} incassate fino al {a.window.date}{today < a.window.date ? ` (oggi è ${today}: contano gli incassi fino a oggi, gli altri si vedranno entro la data)` : ''}, più gli arretrati che non erano entrati in una finestra precedente (dopo il {a.window.since ?? 'consolidato'}). Una fattura di {monthLabel(month)} incassata dopo il {a.window.date} non si perde: entra nell’erogazione successiva.</p>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Fig label={`Maturato su ${monthLabel(month)} · soci`} value={money(matured)} hint="Anche la parte non ancora incassata" />
        <Fig label={`Erogabile il ${a.window.date}`} value={money(eligible)} hint="Solo incassi già in banca, con documento coerente" />
        <Fig label="Ancora da incassare" value={money(waiting)} hint="Entra se rientra entro la data, altrimenti nel mese dopo" />
        <Fig label="Commerciali non soci · erogabile" value={money(outside)} hint="Quota commerciale di chi non è socio" />
      </dl>
      {a.blockers.length > 0 && <p className="text-2xs text-warning">Totale completo non determinabile: {a.blockers.join(' · ')}.</p>}
    </section>

    <section id="spartizione" className="scroll-mt-6 space-y-3">
      <p className="text-2xs text-text-secondary">La cassa che regge l’erogazione è quella di {monthLabel(payMonth)}: {basis === 'effettivo' ? `netto effettivo dei movimenti bancari finora, ${money(pnl.net)}` : `nessun movimento ancora registrato in ${monthLabel(payMonth)}, si usa il netto medio dei mesi precedenti (${money(hyp.avgNet)}), una stima`}.</p>
      <PartnerCapPanel cap={cap} known={capKnown} />
    </section>

    <section id="persone" className="scroll-mt-6 space-y-4">
      <h2 className="text-base font-semibold text-text-primary">Persone</h2>
      <p className="text-2xs text-text-secondary">Piano canonico e parametri letti dalla fonte. Erogabile sulle sole righe integralmente coperte da banca, con documento coerente, nella finestra prevista. Le quote calcolabili sono mostrate anche quando il totale del mese è incompleto. Bonifici e residui del registro usano soltanto imputazioni esplicite e verificate; non disporre un nuovo bonifico da una quota parziale.</p>
      {(a.missingRevenue.length > 0 || a.missingCosts.length > 0 || a.omitted.length > 0) && <details className="rounded-xl border border-border bg-surface p-4"><summary className="cursor-pointer py-1 text-sm text-gold-text">Completa le fonti del calcolo · {a.missingRevenue.length + a.missingCosts.length + a.omitted.length} riscontri</summary><ul className="mt-3 space-y-2 text-2xs text-text-secondary">{a.missingRevenue.map(r => <li key={r.installment_id ?? r.stream_id}>Ricavo atteso: {r.label} · {money(r.amount_net)}. <Link className="inline-block py-2 text-gold-text underline" href={`/economics/accordi?accordo=${encodeURIComponent(r.stream_id)}`}>Verifica accordo e competenza</Link></li>)}{a.missingCosts.map(c => <li key={c.id}>Costo atteso: {c.label}. <Link className="inline-block py-2 text-gold-text underline" href={`/economics/progetti?m=${month}`}>Verifica il piano</Link></li>)}{a.omitted.map((r, n) => <li key={`${r.id}:${n}`}>{r.why}. <Link className="inline-block py-2 text-gold-text underline" href={`/economics/conto-economico?${new URLSearchParams({ m: r.month, vista: 'maturato', riga: r.id })}#righe-economiche`}>{r.label} · {r.month.slice(0, 7)}</Link></li>)}</ul></details>}
      <LabChart key={`soci-${month}`} title="Compensi soci · quote calcolabili" note="Quote del piano sulle righe note e sugli incassi verificati. Quando il mese è incompleto sono parziali e possono variare; non rappresentano il debito completo o una disposizione di pagamento." context={`Competenza ${month} · taglio ${a.observedCutoff}`} series={[{ key: 'matured', label: 'Quota da righe note · può essere parziale' }, { key: 'eligible', label: 'Quota da incassi verificati · può essere parziale' }]} rows={a.soci.map(p => ({ id: p.name, label: p.name, values: { matured: p.matured ?? p.knownMatured, eligible: p.eligible ?? p.knownEligible } }))} />
      <PartnerCapPanel cap={cap} known={capKnown} />
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">{a.soci.map(p => <LabPartnerCompensation key={p.name} person={p} month={month} client={client} accrual={a} />)}</div>
      {signed ? <form action="/api/economics/economics/compensi" method="post"><input type="hidden" name="payload" value={signed.payload} /><input type="hidden" name="signature" value={signed.signature} /><button className="rounded-xl bg-gold px-4 py-2 text-sm text-on-gold">Scarica PDF compensi · bozza</button><p className="text-2xs text-text-tertiary mt-2">Stessa fotografia della pagina, valida 15 minuti e riservata all’utente che l’ha aperta. Nessun invio automatico.</p></form> : <p className="text-2xs text-warning">Esportazione non disponibile: fonte di firma assente.</p>}
      <details className="rounded-xl border border-border p-4"><summary className="text-sm text-gold-text cursor-pointer">Esclusioni e coda della finestra</summary><ul className="space-y-2 mt-3">{report.exclusions.map(e => <li key={e.id} className="text-2xs text-text-secondary">{e.month.slice(0, 7)} · {e.label} · {e.note} · copertura {e.paidOn ?? 'n/d'}.</li>)}</ul>{report.otherSales.map(p => <p key={p.name} className="text-2xs text-text-secondary mt-2">Commerciale non socio: {p.name} · erogabile {money(p.eligible)}.</p>)}</details>
    </section>

    <section id="regole" className="scroll-mt-6 space-y-2 rounded-2xl border border-border bg-surface p-4 sm:p-5">
      <h2 className="text-base font-semibold text-text-primary">Come si assegna la quota commerciale</h2>
      <ul className="list-disc space-y-1 pl-5 text-sm text-text-secondary">
        <li>Il commerciale è quello del cliente in anagrafica (o scritto sulla riga del mese, che vince). Può essere un socio, o una persona esterna.</li>
        <li>Con più commerciali sullo stesso cliente — due soci o tutti e tre — si scrivono separati da «+», per esempio «Walter Giacobbe + Marco Lucci»: la provvigione si divide in parti uguali, al centesimo.</li>
        <li>Senza commerciale la quota (15% sul growth, 6% sul digital) si divide in parti uguali tra i tre soci. Lo stesso accade se la divisione è scelta a mano sull’accordo.</li>
        <li>Chi è socio e commerciale è una persona sola: il bonifico è uno, con le due quote sommate.</li>
      </ul>
    </section>
  </div>
}
