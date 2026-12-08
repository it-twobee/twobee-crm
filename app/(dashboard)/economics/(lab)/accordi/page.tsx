import { labViewGroup, labViewItem } from '@/components/lab/labViewStyles'
import LabPageHeader from '@/components/lab/LabPageHeader'
import { LabRecordScope } from '@/components/lab/LabJourney'
import LabSectionGuide from '@/components/lab/LabSectionGuide'
import { LabReturnFields } from '@/components/lab/LabJourney'
import LabChart from '@/components/lab/LabChart'
import { chartValue } from '@/lib/lab-chart'
import Link from '@/components/lab/LabLink'
import { requireLabAdmin } from '@/lib/lab-guard'
import { loadLabDeals } from '@/lib/lab-deals-load'
import { dealProjects, dealState, installmentLines, knownAmount, type DealLine } from '@/lib/lab-deals'
import { romeToday } from '@/lib/lab-bank'
import { eur2 } from '@/lib/money'
import { labContextMonth } from '@/lib/lab-context'
import { economicsHref } from '@/lib/economics-source'
import { CHART_IDS, PROJECT_STATE_LABEL, canoneContato, dealCharts, projectRows, stateOverview, type ChartId } from '@/lib/lab-deals-view'
import LabAccordiStati from '@/components/lab/LabAccordiStati'
import LabAccordoEdit from '@/components/lab/LabAccordoEdit'
import LabAccordiProgetti, { type ProjectView } from '@/components/lab/LabAccordiProgetti'

export const dynamic = 'force-dynamic'

const money = (value: unknown) => { const n = knownAmount(value); return n == null ? 'n/d' : eur2(n) }

export default async function LabDealsPage({ searchParams }: { searchParams: { q?: string; stato?: string; accordo?: string; m?: string; vista?: string; grafico?: string } }) {
  await requireLabAdmin()
  const today = romeToday()
  const data = await loadLabDeals(today)
  const focused = data.ok ? data.streams.find(s => s.id === searchParams.accordo) : undefined
  const contextMonth = labContextMonth(searchParams.m)
  const query = (searchParams.q ?? '').trim().slice(0, 200)
  const state = ['Da avviare', 'Attivo', 'Sospeso', 'Concluso'].includes(searchParams.stato ?? '') ? searchParams.stato! : ''
  const view = searchParams.vista === 'progetti' ? 'progetti' : 'accordi'
  const chartId: ChartId = (CHART_IDS as readonly string[]).includes(searchParams.grafico ?? '') ? searchParams.grafico as ChartId : 'importi'
  const keep = { q: query, ...(contextMonth ? { m: contextMonth } : {}), ...(view === 'progetti' ? { vista: 'progetti' } : {}), ...(chartId !== 'importi' ? { grafico: chartId } : {}) }
  const url = (value: string) => `/economics/accordi?${new URLSearchParams({ ...keep, stato: value })}`
  const go = (patch: Record<string, string>) => `/economics/accordi?${new URLSearchParams({ ...keep, ...(state ? { stato: state } : {}), ...patch })}`

  return <div className="min-h-full min-w-0 break-words max-w-7xl mx-auto px-4 py-4 sm:px-6 space-y-4">
    <LabPageHeader section="accordi" title="Accordi">
      <p className="text-sm text-text-secondary">Cliente, progetto, patto e documenti: che cosa manca?</p>
      <p className="text-2xs text-text-tertiary mt-1">Importi pattuiti IVA esclusa · si modificano accordi, avvii e pacchetti · in verifica</p>
    </LabPageHeader>
    {data.ok && <LabSectionGuide section="accordi" />}
    {!data.ok ? <p role="alert" className="rounded-xl bg-warning-dim text-warning text-sm p-4">{data.message}</p> : <>
      <aside className="bg-surface border border-border rounded-xl p-4 text-sm text-text-secondary">
        Lo stato del lavoro non è lo stato dei pagamenti. Un accordo concluso può avere rate, fatture e incassi da completare.
        Le spunte del piano sono dichiarazioni: il riscontro completo si verifica in Fatturazione e Banca. Stato, date, importo e progetti coperti si modificano da qui con le stesse regole di Economics.
      </aside>
      <nav aria-label="Vista" className={labViewGroup}>
        {([['accordi', 'Per accordo'], ['progetti', 'Per progetto · avvii e pacchetti']] as const).map(([key, label]) => <Link key={key} href={go({ vista: key === 'progetti' ? 'progetti' : '', accordo: '' })} aria-current={view === key ? 'page' : undefined} className={labViewItem}>{label}</Link>)}
      </nav>
      <form method="get" className="flex gap-2"><LabReturnFields />
        {view === 'progetti' && <input type="hidden" name="vista" value="progetti" />}
        {chartId !== 'importi' && <input type="hidden" name="grafico" value={chartId} />}
        <input name="q" aria-label="Cerca cliente, progetto o accordo" defaultValue={query} maxLength={200} placeholder="Cerca cliente, progetto o accordo" className="min-w-0 flex-1 rounded-xl border border-border-interactive bg-surface px-3 py-2 text-sm text-text-primary" />
        {contextMonth && <input type="hidden" name="m" value={contextMonth} />}
        {state && <input type="hidden" name="stato" value={state} />}
        <button type="submit" className="rounded-xl px-4 py-2 bg-gold text-on-gold text-sm font-medium">Cerca</button>
      </form>
      <nav aria-label="Stato del lavoro" className={labViewGroup}>
        {['', 'Da avviare', 'Attivo', 'Sospeso', 'Concluso'].map(s => <Link key={s} href={url(s)} aria-current={state === s ? 'page' : undefined} className={labViewItem}>{s || 'Tutti'}</Link>)}
      </nav>
      {(() => {
        const clients = new Map(data.clients.map(c => [c.id, c.display_name || c.company_name]))
        const projects = new Map(data.projects.map(p => [p.id, p]))
        const covered = new Set(data.streams.flatMap(s => dealProjects(s, data.coverage).ids))
        const match = (text: string) => !query || text.toLocaleLowerCase('it').includes(query.toLocaleLowerCase('it'))
        const rows = data.streams.map(stream => ({ stream, scope: dealProjects(stream, data.coverage), status: dealState(stream, today) }))
          .filter(({ stream, scope, status }) => searchParams.accordo ? stream.id === searchParams.accordo : (!state || status.label === state)
            && match([stream.label, clients.get(stream.client_id ?? ''), ...scope.ids.map(id => projects.get(id)?.name)].filter(Boolean).join(' ')))
          .sort((a, b) => (clients.get(a.stream.client_id ?? '') ?? '').localeCompare(clients.get(b.stream.client_id ?? '') ?? '') || a.stream.label.localeCompare(b.stream.label))
        const without = data.projects.filter(p => !focused && p.client_id && !p.deleted_at && !covered.has(p.id) && match(`${p.name} ${clients.get(p.client_id) ?? ''}`))
        const lines = (records: DealLine[], side: 'ricavo' | 'costo' = 'ricavo') => records.length ? <ul className="mt-1 space-y-1">{records.map(line => <li key={line.id} className="text-2xs text-text-secondary">
          {data.months.get(line.month_id) ? <Link className="text-gold-text underline" href={`/economics/conto-economico?m=${data.months.get(line.month_id)}&vista=maturato&riga=${encodeURIComponent(line.id)}&tipoRiga=${side}#righe-economiche`}>Competenza {data.months.get(line.month_id)!.slice(0, 7)}</Link> : 'Competenza n/d'} · {line.invoice_id
            ? <Link className="text-gold-text underline" href={`/economics/fatturazione?documento=${encodeURIComponent(line.invoice_id)}`}>Apri fattura collegata</Link>
            : 'fattura non collegata alla riga'} · pagamento: da verificare in banca.
        </li>)}</ul> : <p className="text-2xs text-text-tertiary mt-1">Nessuna riga collegata: documento e pagamento n/d.</p>
        return <>
          {searchParams.accordo && <div className="rounded-xl border border-border bg-surface p-3 text-sm text-text-secondary">{focused ? 'Accordo aperto dal collegamento: calendario e documenti sono espansi.' : 'L’accordo richiesto non è disponibile nella fonte letta.'} <Link href={contextMonth ? `/economics/accordi?m=${contextMonth}` : '/economics/accordi'} className="text-gold-text underline">Mostra tutti gli accordi</Link></div>}
          <p className="text-2xs text-text-secondary">{rows.length} accordi per questa selezione. I contratti condivisi compaiono una volta sola.</p>
          {(() => {
            const sum = (billing: string) => rows.filter(r => r.stream.billing === billing && r.stream.status !== 'bozza').reduce((t, r) => t + Number(r.stream.amount || 0), 0)
            const packs = rows.filter(r => r.scope.shared).length
            const canoni = rows.filter(r => canoneContato(r.stream))
            const fermi = rows.filter(r => r.stream.billing === 'recurring' && ['sospeso', 'concluso'].includes(r.stream.status)).length
            const charts = dealCharts({ streams: rows.map(r => r.stream), installments: data.installments, coverage: data.coverage, clients, today })
            const chart = charts[chartId]
            const tiles: [string, string, string][] = [['Accordi selezionati', String(rows.length), `${rows.filter(r => r.status.label === 'Attivo').length} attivi`], ['Canoni mensili', money(canoni.reduce((t, r) => t + Number(r.stream.amount || 0), 0)), `${canoni.length} accordi · non in bozza${fermi ? ` · ${fermi} ${fermi === 1 ? 'sospeso o concluso escluso' : 'sospesi o conclusi esclusi'}` : ''}`], ['Accordi a corpo', money(sum('one_off')), `${rows.filter(r => r.stream.billing === 'one_off').length} accordi · totale pattuito`], ['Pacchetti', String(packs), 'accordi su più progetti'], ['Progetti senza accordo', String(without.length), 'da collegare a un accordo']]
            return <>
              <dl id="sintesi" className="grid grid-cols-2 gap-3 lg:grid-cols-5">{tiles.map(([label, value, sub]) => <div key={label} className="rounded-xl border border-border bg-surface p-4"><dt className="text-2xs font-semibold text-text-secondary">{label}</dt><dd className="mt-1 text-xl font-bold tabular-nums text-text-primary">{value}</dd><dd className="mt-1 text-2xs text-text-secondary">{sub}</dd></div>)}</dl>
              <LabAccordiStati key={`stati-${query}-${state}-${focused?.id ?? ''}`} rows={stateOverview(rows.map(r => r.stream),
                projectRows(data.projects, data.streams, data.coverage, data.shares, clients, today).filter(p => rows.some(r => r.scope.ids.includes(p.project.id))), clients, today)} />
              <details open={!!searchParams.grafico} className="rounded-2xl border border-border p-3"><summary className="cursor-pointer text-sm text-gold-text">Altre analisi: importi, calendario rate, avvii, pacchetti</summary><div className="mt-3 space-y-3">
              <nav aria-label="Scegli il grafico" className="flex flex-wrap gap-2">{CHART_IDS.map(id => <Link key={id} href={go({ grafico: id === 'importi' ? '' : id })} aria-current={chartId === id ? 'page' : undefined} className={`min-h-11 rounded-xl border px-3 py-2 text-sm ${chartId === id ? 'border-border-strong bg-surface-active text-text-primary' : 'border-border text-text-secondary hover:bg-surface-hover'}`}>{charts[id].label}</Link>)}</nav>
              <LabChart chartId="analisi" key={`accordi-${chartId}-${query}-${state}-${focused?.id ?? ''}`} title={chart.title} note={chart.note} context={`Stato ${state || 'tutti'} · osservazione ${today}`} initialType={chart.type} singleGroup={chart.singleGroup} groupLabel={chart.groupLabel} initialGroup={chart.initialGroup} series={chart.series} rows={chart.rows} />
              </div></details>
            </>
          })()}
          {view === 'progetti' ? (() => {
            const views: ProjectView[] = projectRows(data.projects, data.streams, data.coverage, data.shares, clients, today)
              .filter(r => !query || match(`${r.project.name} ${r.client} ${r.deals.map(d => d.stream.label).join(' ')}`))
              .map(r => ({ id: r.project.id, name: r.project.name, client: r.client, start: r.project.start_date ?? null, earliest: r.earliestDealStart, mismatch: r.startMismatch, state: r.state, stateLabel: PROJECT_STATE_LABEL[r.state], monthly: r.monthly, oneOff: r.oneOff,
                deals: r.deals.map(d => ({ id: d.stream.id, label: d.stream.label, status: d.stream.status, statusLabel: dealState(d.stream, today).label, billing: d.stream.billing, share: d.share, amount: d.amount, covers: dealProjects(d.stream, data.coverage).ids.length, start_date: d.stream.start_date })) }))
            const editDeals = data.streams.map(s => ({ id: s.id, label: s.label, status: s.status, billing: s.billing, amount: Number(s.amount || 0), start_date: s.start_date, end_date: s.end_date }))
            const covers = Object.fromEntries(data.streams.map(s => [s.id, dealProjects(s, data.coverage).ids.map(id => ({ project_id: id, percent: (() => { const q = data.shares.get(s.id)?.get(id); return q == null ? null : Math.round(q * 10000) / 100 })() }))]))
            const editProjects = data.projects.filter(p => !p.deleted_at).map(p => ({ id: p.id, name: p.name, client: clients.get(p.client_id ?? '') ?? 'Cliente da attribuire' }))
            return <LabAccordiProgetti rows={views} deals={editDeals} covers={covers} projects={editProjects} />
          })() : null}
          <ul id="dati-prove" className={`space-y-3 scroll-mt-6 ${view === 'progetti' ? 'hidden' : ''}`}>{rows.map(({ stream, scope, status }) => {
            const installments = data.installments.filter(i => i.stream_id === stream.id).sort((a, b) => a.due_month.localeCompare(b.due_month) || a.id.localeCompare(b.id))
            const costs = data.costs.filter(c => c.project_id && scope.ids.includes(c.project_id))
            return <LabRecordScope key={stream.id} anchor={`accordo-${stream.id}`}><li id={`accordo-${stream.id}`} className="rounded-2xl border border-border bg-surface p-4 space-y-3">
              <header><p className="text-2xs text-text-secondary">{stream.client_id && clients.has(stream.client_id)
                ? <Link className="text-gold-text underline" href={`${economicsHref(stream.client_id)}`}>{clients.get(stream.client_id)}</Link> : 'Cliente da verificare'}</p>
                <div className="flex flex-col gap-2 sm:flex-row sm:justify-between sm:items-start mt-1"><div className="min-w-0 space-y-1.5"><div className="flex flex-wrap items-center gap-2"><span className={`rounded-full px-2 py-0.5 text-2xs font-semibold ${status.label === 'Attivo' ? 'bg-success-dim text-success' : status.label === 'Da avviare' ? 'bg-info-dim text-info' : status.label === 'Sospeso' ? 'bg-warning-dim text-warning' : 'bg-surface-hover text-text-secondary'}`}>{status.label}</span><span className="rounded-full border border-border px-2 py-0.5 text-2xs text-text-secondary">{stream.billing === 'recurring' ? 'Canone' : 'A corpo'}</span>{scope.shared && <span className="rounded-full bg-info-dim px-2 py-0.5 text-2xs font-semibold text-info">Pacchetto · {scope.ids.length} progetti</span>}</div><h2 className="text-base font-semibold text-text-primary break-words">{stream.label}</h2></div><span className="text-sm font-semibold text-text-primary whitespace-nowrap">{money(stream.amount)}{stream.billing === 'recurring' ? '/mese' : stream.billing === 'one_off' ? ' a corpo' : ' · frequenza n/d'}</span></div>
              </header>
              {stream.client_id && clients.has(stream.client_id) && <Link className="inline-flex min-h-11 items-center rounded-xl border border-border-interactive px-3 text-sm text-gold-text hover:bg-surface-hover" href={economicsHref(stream.client_id)}>Gestisci accordi e costi del cliente</Link>}
              <p className="text-2xs text-text-secondary"><strong className="text-text-primary">{status.label}</strong> · {status.detail}. Stato in fonte: {stream.status}.</p>
              <p className="text-2xs text-text-secondary">Dal {stream.start_date ?? 'n/d'} al {stream.end_date ?? 'termine non registrato'} · {stream.kind}{stream.billing === 'recurring' ? ` · fattura ${({ 1: 'ogni mese', 2: 'ogni 2 mesi', 3: 'ogni trimestre', 6: 'ogni semestre', 12: 'ogni anno' } as Record<number, string>)[stream.invoice_every ?? 1] ?? 'ogni mese'}` : ''} · riscontri completi n/d.</p>
              <p className="text-2xs text-text-secondary">Progetti: {scope.ids.length ? scope.ids.map((id, index) => {
                const project = projects.get(id)
                return <span key={id}>{index > 0 && ' · '}{project && !project.deleted_at
                  ? <Link className="text-gold-text underline" href={`/progetti/${id}`}>{project.name}</Link>
                  : project ? `${project.name} (archiviato)` : 'Progetto da verificare'}</span>
              }) : 'nessun progetto attribuibile dalla fonte canonica'}.</p>
              {scope.shared && <p className="text-2xs text-warning">Accordo condiviso: il valore si ripartisce secondo le quote scritte nell’accordo (parti uguali se non ce ne sono). Per vederle o correggerle apri il cliente → Economics → Dettagli dell’accordo; se non fanno 100% il margine dei progetti è non attribuibile.</p>}
              {scope.needsReview && <p className="text-2xs text-warning">Copertura singola e progetto principale non coincidono: verificare il collegamento, senza attribuzione automatica.</p>}
              <details><summary className="text-sm text-gold-text cursor-pointer py-1">Modifica accordo, avvio e progetti coperti</summary>
                <div className="mt-2"><LabAccordoEdit deal={{ id: stream.id, label: stream.label, status: stream.status, billing: stream.billing, amount: Number(stream.amount || 0), start_date: stream.start_date, end_date: stream.end_date }}
                  projects={data.projects.filter(p => !p.deleted_at).map(p => ({ id: p.id, name: p.name, client: clients.get(p.client_id ?? '') ?? 'Cliente da attribuire' }))}
                  cover={scope.ids.map(id => ({ project_id: id, percent: (() => { const q = data.shares.get(stream.id)?.get(id); return q == null ? null : Math.round(q * 10000) / 100 })() }))} /></div>
              </details>
              <details open={focused?.id === stream.id}><summary className="text-sm text-gold-text cursor-pointer py-1">Calendario e documenti</summary>
                {installments.length ? <ul className="divide-y divide-border">{installments.map(i => <li key={i.id} className="py-3">
                  <p className="text-sm text-text-primary">{i.due_month.slice(0, 7)} · {i.label || 'Rata'} · {money(i.amount)}</p>
                  <p className="text-2xs text-text-secondary">Nel piano: fatturata {i.invoiced ? 'sì' : 'no'}, pagata {i.paid ? 'sì' : 'no'}. Sono spunte dichiarate, non prove bancarie.</p>
                  {lines(installmentLines(i.id, data.revenue))}
                </li>)}</ul> : <>
                  <p className="text-2xs text-text-secondary mt-2">{stream.billing === 'recurring' ? 'Canone: riscontri delle competenze già registrate.' : 'Nessuna rata registrata. Il calendario resta da definire/verificare.'}</p>
                  {lines(data.revenue.filter(l => l.stream_id === stream.id))}
                </>}
              </details>
              <details><summary className="text-sm text-gold-text cursor-pointer py-1">Subappalti dei progetti coperti · {costs.length || 'da verificare'}</summary>
                <p className="text-2xs text-text-secondary mt-2">Voci condivise del progetto, non nuovi costi per ogni accordo. Non vengono sommate o attribuite a questo patto senza prova.</p>
                {!costs.length && <p className="text-2xs text-text-secondary mt-2">Nessun patto esterno in archivio per questi progetti: assenza di subappalto da confermare, importo n/d.</p>}
                <ul className="divide-y divide-border">{costs.map(c => <li key={c.id} className="py-3">
                  <p className="text-sm text-text-primary">{c.label} · {c.supplier || 'Fornitore n/d'} · {money(c.amount)} / {c.frequency}</p>
                  <p className="text-2xs text-text-secondary">{projects.get(c.project_id ?? '')?.name ?? 'Progetto n/d'} · voce {c.is_active ? 'attiva' : 'non attiva'} nel piano; stato del patto esterno n/d.</p>
                  {lines(data.costLines.filter(l => l.cost_item_id === c.id), 'costo')}
                </li>)}</ul>
              </details>
            </li></LabRecordScope>
          })}</ul>
          {!rows.length && <p className="text-sm text-text-secondary">Nessun accordo per questa selezione.</p>}
          {!state && !searchParams.accordo && <section className="rounded-2xl border border-border bg-surface p-4"><h2 className="text-base text-text-primary font-semibold">Progetti senza accordo attribuibile · {without.length}</h2><p className="text-2xs text-text-secondary mt-1">Importo n/d. Nessun progetto riceve un valore zero per completare l’elenco.</p><ul className="mt-3 space-y-2">{without.map(p => <li key={p.id} className="text-sm text-text-secondary">{clients.get(p.client_id!) ?? 'Cliente n/d'} · <Link className="text-gold-text underline" href={`/progetti/${p.id}`}>{p.name}</Link></li>)}</ul></section>}
        </>
      })()}
      <p className="text-2xs text-text-tertiary">Fonte: accordi, rate, patti esterni e collegamenti documentali registrati. Lettura avviata {data.observedAt}; completezza e confronto con le sezioni in uso da verificare.</p>
    </>}
  </div>
}
