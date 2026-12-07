'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import {
  Wallet, TrendingUp, TrendingDown, CalendarClock, Target, Sparkles,
  Repeat, Package, AlertTriangle, Info, Briefcase, Clock,
} from 'lucide-react'
import { formatCurrency } from '@/lib/utils'
import { monthLabel, type PlConfig, type PlKind } from '@/lib/pl'
import {
  billing, relationship, forecast, rfmRaw, rfmScore, trend, upsell, contribution,
  type ClientInput, type ClientMonth, type RfmRaw, type Metric,
} from '@/lib/client-economics'
import type { Riscontro } from '@/lib/client-storico'
import type { Grandezze } from '@/lib/client-grandezze'
import { type CatalogService } from '@/components/economics/ContractsPanel'
import { ClientDealsPanel } from '@/components/economics/ClientDealsPanel'
import type { CostActual } from '@/lib/costs'
import { mrrOrigin, PAYMENT_STATUS_HINT } from '@/lib/economics-source'
import type { SubItem } from '@/lib/subcontracts'

const eur = (n: number) => formatCurrency(Math.round(n))
const pc = (n: number) => `${n >= 0 ? '+' : ''}${(n * 100).toFixed(0)}%`

const PAY_LABEL: Record<string, string> = {
  pagato: 'Tutto incassato', in_attesa: 'Da pagare', scaduto: 'Non pagato',
}
const PAY_TONE: Record<string, string> = {
  pagato: 'bg-success-dim border-success/40 text-success',
  in_attesa: 'bg-warning-dim border-warning/40 text-warning',
  scaduto: 'bg-error-dim border-error/40 text-error',
}

const RFM_TONE: Record<string, string> = {
  'Campione': 'bg-success-dim border-success/40 text-success',
  'Cliente forte': 'bg-success-dim border-success/40 text-success',
  'Fedele': 'bg-info-dim border-info/40 text-info',
  'Da coltivare': 'bg-info-dim border-info/40 text-info',
  'Nuovo o sporadico': 'bg-accent-dim border-accent/40 text-accent',
  'Da recuperare': 'bg-warning-dim border-warning/40 text-warning',
  'Dormiente': 'bg-error-dim border-error/40 text-error',
}

export function ClientEconomicsTab({
  client, base, config, kind, catalog, basePath,
  services, profiles, canEdit, mrrStored, mrrSource, paymentStatus,
  subItems = [], actuals = [], month, storico, copertura = [], grandezze,
}: {
  client: ClientInput
  /** RFM è relativo: serve la fotografia degli altri clienti per i quintili */
  base: RfmRaw[]
  config: PlConfig
  kind: PlKind
  catalog: { service_type: string; service_subtype: string | null; label: string; standard_price: number | null }[]
  basePath: string
  /** listino: alimenta gli accordi «da catalogo» */
  services: CatalogService[]
  profiles: { id: string; full_name: string }[]
  canEdit: boolean
  /** il numero che sta in anagrafica e chi l'ha scritto: i contratti o una persona */
  mrrStored: number
  mrrSource: 'contratti' | 'anagrafica'
  paymentStatus: string
  /** §192 — i lavori affidati fuori sui progetti di questo cliente */
  subItems?: SubItem[]
  /** le righe di costo del mese su quei lavori: dicono cosa è già atterrato */
  actuals?: CostActual[]
  /** il mese che il conto economico sta guardando */
  month: string
  /** §519 — da fatture e incassi in banca; il conto economico solo se non ce ne sono */
  storico: { fonte: 'fatture'; mesi: ClientMonth[]; riscontri: Riscontro[] }
  /** §531 — i progetti coperti da ogni accordo, con la quota (frazione di 1; vuota = parti uguali) */
  copertura?: { stream_id: string; project_id: string; share_pct: number | null }[]
  /** §532 — contrattualizzato, fatturato, incassato mese per mese */
  grandezze?: Grandezze
}) {
  // il conto economico resta la base di RFM e margine; il fatturato che si legge è quello vero
  const letto = useMemo(() => ({ ...client, history: storico.mesi }), [client, storico.mesi])
  const b = useMemo(() => billing(letto), [letto])
  const rel = useMemo(() => relationship(client), [client])
  const fc = useMemo(() => forecast(client, 6), [client])
  const rfm = useMemo(() => rfmScore(rfmRaw(client), base), [client, base])
  const tr = useMemo(() => trend(letto), [letto])
  const contrib = useMemo(() => contribution(client, config, kind), [client, config, kind])
  const opportunities = useMemo(() => upsell(client, catalog), [client, catalog])

  // il canone attivo è la somma dei contratti; finché non ce ne sono resta il
  // numero d'anagrafica, e va detto da dove viene invece di mostrare zero
  const fromContracts = client.streams
    .filter(s => s.billing === 'recurring' && s.status === 'attivo')
    .reduce((n, s) => n + s.amount, 0)
  /* §176: il canone del cliente è la somma dei suoi contratti, punto.
     `clients.mrr` resta solo come residuo storico di chi non ha ancora quotato,
     e come tale si segnala — non si mostra al posto del numero vero. */
  const sold = client.streams.filter(s => s.status !== 'bozza')
  const derived = sold.length > 0
  const mrr = fromContracts
  const origin = mrrOrigin(derived ? 'contratti' : 'anagrafica', sold.length)
  const peak = Math.max(1, ...letto.history.map(h => h.amount), ...fc.rows.map(r => r.amount))

  return (
    <div className="space-y-5">

      <div className="grid gap-3 sm:grid-cols-2">
        <Kpi icon={<Wallet className="w-4 h-4 text-gold-text" />} label="Fatturato storico" m={b.lifetime} fmt={eur} />
        <Kpi icon={tr.ready && tr.value < 0 ? <TrendingDown className="w-4 h-4 text-error" /> : <TrendingUp className="w-4 h-4 text-success" />}
          label="Andamento" m={tr} fmt={pc} tone={tr.ready ? (tr.value < 0 ? 'error' : 'success') : undefined} />
      </div>

      {grandezze && grandezze.mesi.length > 0 && <TreGrandezze g={grandezze} />}

      {/* ── §194 · un posto solo dove si quota: per lavoro ── */}
      <ClientDealsPanel
        clientId={client.id}
        clientName={client.name}
        projects={client.projects.map(p => ({ id: p.id, name: p.name, status: p.status }))}
        streams={client.streams}
        installments={client.installments}
        subItems={subItems}
        actuals={actuals}
        services={services}
        profiles={profiles}
        canEdit={canEdit}
        defaultKind={kind}
        defaultStart={client.contract_start?.slice(0, 10) ?? null}
        defaultEnd={client.contract_end?.slice(0, 10) ?? null}
        month={month}
        copertura={copertura}
      />

      {!derived && mrrStored > 0 && (
        <p className="flex items-start gap-2 text-2xs text-warning">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          Resta un canone storico di {eur(mrrStored)}/mese in anagrafica, senza nessun contratto dietro. Non si
          scrive più da nessuna parte: il conto economico lo genera come riga «senza contratto» e la marginalità
          per progetto non lo vede. Quota i progetti qui sopra e sparisce da solo.
        </p>
      )}

      {/* ── segmentazione ── */}
      <section className="bg-surface border border-border rounded-2xl p-5 shadow-soft">
        <div className="flex items-start justify-between gap-3 flex-wrap mb-3">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-bold text-text-primary">
              <Target className="w-4 h-4 text-accent" />Segmentazione RFM
            </h3>
            <p className="text-2xs text-text-tertiary mt-0.5">{rfm.basis}</p>
          </div>
          {rfm.ready && (
            <span className={`text-2xs font-semibold px-2.5 py-1 rounded-full border ${RFM_TONE[rfm.label] ?? 'bg-surface-active border-border-strong text-text-secondary'}`}>
              {rfm.label}
            </span>
          )}
        </div>

        {rfm.ready ? (
          <div className="grid gap-3 sm:grid-cols-3">
            <Score label="Recency" hint="da quanto non fattura" value={rfm.r} />
            <Score label="Frequency" hint="mesi con fatturato su 12" value={rfm.f} />
            <Score label="Monetary" hint="fatturato ultimi 12 mesi" value={rfm.m} />
          </div>
        ) : (
          <NotReady basis={rfm.basis} />
        )}
      </section>

      {/* ── previsionale ── */}
      <section className="bg-surface border border-border rounded-2xl p-5 shadow-soft">
        <div className="flex items-start justify-between gap-3 flex-wrap mb-3">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-bold text-text-primary">
              <Sparkles className="w-4 h-4 text-gold-text" />Previsionale 6 mesi, dal mese in corso
            </h3>
            <p className="text-2xs text-text-tertiary mt-0.5">
              Non è una stima: è la somma dei contratti attivi se nessuno disdice
            </p>
          </div>
          {fc.total.ready && <span className="text-lg font-bold text-text-primary tabular">{eur(fc.total.value)}</span>}
        </div>

        {fc.total.ready ? (
          <>
            <div className="space-y-1.5">
              {fc.rows.map(r => (
                <div key={r.month} className="flex items-center gap-3">
                  <span className="w-24 shrink-0 text-2xs text-text-secondary">{monthLabel(r.month)}</span>
                  <div className="flex-1 h-2 rounded-full bg-surface-active overflow-hidden">
                    <div className="h-full rounded-full bg-gold" style={{ width: `${Math.min(100, (r.amount / peak) * 100)}%` }} />
                  </div>
                  <span className="w-20 shrink-0 text-right text-2xs tabular text-text-primary">{eur(r.amount)}</span>
                </div>
              ))}
            </div>
            {fc.expiring.length > 0 && (
              <p className="flex items-start gap-2 text-2xs text-warning mt-3">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                {fc.expiring.length} contratt{fc.expiring.length > 1 ? 'i scadono' : 'o scade'} dentro l&apos;orizzonte:{' '}
                {fc.expiring.map(s => s.label).join(' · ')}. Il previsionale cala da lì in poi.
              </p>
            )}
          </>
        ) : (
          <NotReady basis={fc.total.basis} action="Aggiungi i contratti nella scheda Economics del progetto." />
        )}
      </section>

      <div>
        {/* ── storico ── */}
        <section className="bg-surface border border-border rounded-2xl p-5 shadow-soft">
          <div className="flex items-start justify-between gap-2 flex-wrap mb-1">
            <h3 className="text-sm font-bold text-text-primary">Fatturato mese per mese</h3>
            {/* §178: lo stato esiste solo se esiste qualcosa da incassare */}
            {letto.history.length > 0 || client.installments.length > 0 ? (
              <span className={`text-2xs font-semibold px-2 py-0.5 rounded-full border ${PAY_TONE[paymentStatus] ?? 'bg-surface-active border-border-strong text-text-secondary'}`}
                title={PAYMENT_STATUS_HINT}>
                {PAY_LABEL[paymentStatus] ?? paymentStatus}
              </span>
            ) : (
              <span className="text-2xs text-text-tertiary" title="Nessuna rata né riga di conto economico: non c'è ancora niente da incassare">
                nessuna scadenza
              </span>
            )}
          </div>
          <p className="text-2xs text-text-tertiary mb-1">
            {storico.mesi.length
              ? 'Dalle fatture emesse; l’incasso è la data del movimento in banca.'
              : 'Nessuna fattura emessa per questo cliente: il fatturato nasce dalle fatture, non dal conto economico.'}
          </p>
          <p className="text-2xs text-text-tertiary mb-3">{b.lifetime.basis}</p>
          {storico.riscontri.length > 0 && (
            <div className="mb-3 rounded-xl border border-warning/40 bg-warning-dim p-3">
              <p className="flex items-center gap-1.5 text-2xs font-bold text-warning"><AlertTriangle className="w-3.5 h-3.5 shrink-0" />Manca il riscontro</p>
              <ul className="mt-1.5 space-y-1">
                {storico.riscontri.slice(0, 6).map((r, i) => (
                  <li key={i} className="text-2xs text-text-secondary"><span className="font-semibold text-text-primary">{monthLabel(r.month)}</span> · {r.amount > 0.005 ? `${eur(r.amount)} · ` : ''}{r.detail}</li>
                ))}
                {storico.riscontri.length > 6 && <li className="text-2xs text-text-tertiary">e altri {storico.riscontri.length - 6}</li>}
              </ul>
            </div>
          )}
          {letto.history.length === 0 ? (
            <NotReady basis="nessuna fattura emessa per questo cliente"
              action="Compare quando carichi la fattura o la colleghi a un accordo da Economics." />
          ) : (
            <div className="space-y-1.5">
              {letto.history.slice(-12).map(h => (
                <div key={h.month} className="flex items-center gap-3">
                  <Link href={`/economics/conto-economico?m=${h.month}`} className="w-24 shrink-0 text-2xs text-text-secondary hover:text-gold-text">
                    {monthLabel(h.month)}
                  </Link>
                  <div className="flex-1 h-2 rounded-full bg-surface-active overflow-hidden">
                    <div className="h-full rounded-full bg-success" style={{ width: `${Math.min(100, (h.amount / peak) * 100)}%` }} />
                  </div>
                  <span className="w-20 shrink-0 text-right text-2xs tabular text-text-primary">{eur(h.amount)}</span>
                  {h.amount > h.paid && (
                    <span className="text-2xs text-warning shrink-0" title="Non ancora incassato">•</span>
                  )}
                </div>
              ))}
            </div>
          )}
          <div className="grid grid-cols-2 gap-2 mt-3 pt-3 border-t border-border">
            <Small label="Incassato" m={b.collected} />
            <Small label="Da incassare" m={b.unpaid} tone={b.unpaid.value > 0 ? 'warning' : undefined} />
            <Small label="Media mensile" m={b.avgMonth} />
            <Small label="Residuo TwoBee" m={contrib.residual} />
          </div>
        </section>
      </div>

      {/* ── opportunità ── */}
      {opportunities.length > 0 && (
        <section className="bg-surface border border-border rounded-2xl p-5 shadow-soft">
          <h3 className="flex items-center gap-2 text-sm font-bold text-text-primary mb-1">
            <Package className="w-4 h-4 text-info" />Servizi mai venduti a questo cliente
          </h3>
          <p className="text-2xs text-text-tertiary mb-3">
            Dal catalogo, con il prezzo di listino dove è compilato
          </p>
          <div className="flex flex-wrap gap-1.5">
            {opportunities.map(s => (
              <span key={`${s.service_type}|${s.service_subtype ?? ''}`}
                className="text-2xs px-2.5 py-1.5 rounded-lg border border-border text-text-secondary">
                {s.label}
                {s.standard_price != null && (
                  <span className="text-text-tertiary"> · {eur(s.standard_price)}</span>
                )}
              </span>
            ))}
          </div>
        </section>
      )}

      <p className="flex items-start gap-2 text-2xs text-text-tertiary">
        <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
        Gli indicatori che non hanno abbastanza dati lo dicono invece di mostrare zero: uno zero si legge
        come «vale zero» e su un rapporto appena avviato porterebbe a decisioni sbagliate. Si popolano
        man mano che registri mesi e contratti.
      </p>
    </div>
  )
}

function Kpi({ icon, label, m, fmt, tone }: {
  icon: React.ReactNode; label: string; m: Metric; fmt: (n: number) => string; tone?: 'success' | 'error'
}) {
  return (
    <div className="bg-surface border border-border rounded-2xl p-4 shadow-soft">
      <div className="flex items-center gap-2 mb-1.5">{icon}
        <span className="text-2xs font-semibold text-text-secondary uppercase tracking-wider truncate">{label}</span>
      </div>
      {m.ready ? (
        <>
          <div className={`text-xl font-bold tabular ${tone === 'error' ? 'text-error' : tone === 'success' ? 'text-success' : 'text-text-primary'}`}>
            {fmt(m.value)}
          </div>
          <div className="text-2xs text-text-tertiary mt-0.5 truncate" title={m.basis}>{m.basis}</div>
        </>
      ) : (
        <>
          <div className="text-xl font-bold text-text-tertiary">—</div>
          <div className="text-2xs text-text-tertiary mt-0.5 leading-snug">{m.basis}</div>
        </>
      )}
    </div>
  )
}

function Score({ label, hint, value }: { label: string; hint: string; value: number }) {
  return (
    <div className="rounded-xl border border-border p-3">
      <div className="flex items-baseline gap-2">
        <span className="text-2xl font-bold text-text-primary tabular">{value}</span>
        <span className="text-2xs text-text-tertiary">/5</span>
      </div>
      <div className="text-2xs font-semibold text-text-secondary mt-1">{label}</div>
      <div className="text-2xs text-text-tertiary">{hint}</div>
      <div className="flex gap-0.5 mt-2">
        {[1, 2, 3, 4, 5].map(i => (
          <span key={i} className={`h-1.5 flex-1 rounded-full ${i <= value ? 'bg-accent' : 'bg-surface-active'}`} />
        ))}
      </div>
    </div>
  )
}

function Small({ label, m, tone }: { label: string; m: Metric; tone?: 'warning' }) {
  return (
    <div>
      <div className="text-2xs text-text-tertiary">{label}</div>
      <div className={`text-sm font-semibold tabular ${tone === 'warning' ? 'text-warning' : 'text-text-primary'}`}>
        {m.ready ? eur(m.value) : '—'}
      </div>
    </div>
  )
}

/** Un indicatore che non c'è deve spiegare perché, non mostrare zero. */
function NotReady({ basis, action }: { basis: string; action?: string }) {
  return (
    <div className="rounded-xl border border-dashed border-border p-4 text-center">
      <p className="text-2xs text-text-tertiary">{basis}</p>
      {action && <p className="text-2xs text-gold-text font-semibold mt-1">{action}</p>}
    </div>
  )
}

/* §532 — venduto, fatturato, incassato: tre fonti, tre colonne, mai sommate */
function TreGrandezze({ g }: { g: Grandezze }) {
  const [tutti, setTutti] = useState(false)
  const mesi = (tutti ? g.mesi : g.mesi.slice(-12)).slice().reverse()
  const nd = (v: number | null) => v === null ? 'n/d' : eur(v)
  return (
    <section className="bg-surface border border-border rounded-2xl p-5 shadow-soft">
      <div className="flex items-start justify-between gap-3 flex-wrap mb-3">
        <div>
          <h3 className="text-sm font-bold text-text-primary">Contrattualizzato · fatturato · incassato</h3>
          <p className="text-2xs text-text-tertiary mt-0.5">Tre cose diverse, dalla loro fonte. Una fattura e il suo bonifico sono la stessa vendita vista due volte: non si sommano.</p>
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-3 mb-3">
        <Grandezza titolo="Contrattualizzato" valore={eur(g.totali.contrattualizzato)} fonte="Accordi e scadenze: gli impegni economici maturati" />
        <Grandezza titolo="Fatturato" valore={nd(g.totali.fatturato)} fonte={g.archivioDa ? 'Fatture e note di credito emesse' : 'Nessuna fattura in archivio'} />
        <Grandezza titolo="Incassato" valore={nd(g.totali.incassato)} fonte={g.archivioDa ? 'Fatture con la data del movimento riconciliato in banca' : 'Nessuna fattura in archivio'} />
      </div>
      {g.archivioDa && (g.daFatturare !== null || g.daIncassare !== null) && (
        <div className="flex flex-wrap gap-x-5 gap-y-1 mb-3 text-2xs">
          <span className={g.daFatturare ? 'font-semibold text-warning' : 'text-text-secondary'}>Da fatturare: {nd(g.daFatturare)} <span className="font-normal text-text-tertiary">(maturato nel contratto, non ancora in fattura)</span></span>
          <span className={g.daIncassare ? 'font-semibold text-warning' : 'text-text-secondary'}>Da incassare: {nd(g.daIncassare)} <span className="font-normal text-text-tertiary">(fatturato, non ancora arrivato)</span></span>
          {g.fuoriBanca.fatture > 0 && <span className="text-text-secondary">Chiuse fuori banca: {eur(g.fuoriBanca.importo)} <span className="text-text-tertiary">({g.fuoriBanca.fatture === 1 ? '1 fattura' : `${g.fuoriBanca.fatture} fatture`} · {g.fuoriBanca.fonti.join(', ')}; pagate, ma non incassate in banca)</span></span>}
          <span className="text-text-tertiary">confronto dal {monthLabel(g.archivioDa)}, quando comincia l’archivio delle fatture</span>
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[420px] text-2xs">
          <thead><tr className="text-left text-text-tertiary">
            <th scope="col" className="py-1.5 pr-3 font-semibold">Mese</th>
            <th scope="col" className="py-1.5 px-2 text-right font-semibold">Contrattualizzato</th>
            <th scope="col" className="py-1.5 px-2 text-right font-semibold">Fatturato</th>
            <th scope="col" className="py-1.5 pl-2 text-right font-semibold">Incassato</th>
          </tr></thead>
          <tbody>
            {mesi.map(m => (
              <tr key={m.month} className="border-t border-border/60">
                <td className="py-1.5 pr-3 text-text-secondary">{monthLabel(m.month)}</td>
                <td className="py-1.5 px-2 text-right tabular text-text-primary">{eur(m.contrattualizzato)}</td>
                <td title={m.recuperato ? 'Sotto il contratto, recuperato da una fattura successiva' : undefined} className={`py-1.5 px-2 text-right tabular ${m.mancante > 0 ? 'text-warning' : 'text-text-primary'}`}>{nd(m.fatturato)}</td>
                <td className="py-1.5 pl-2 text-right tabular text-text-primary">{nd(m.incassato)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {g.mesi.length > 12 && (
        <button type="button" onClick={() => setTutti(v => !v)} className="mt-2 text-2xs font-semibold text-gold-text hover:opacity-80">{tutti ? 'Mostra solo gli ultimi 12 mesi' : `Mostra tutti i ${g.mesi.length} mesi`}</button>
      )}
      <p className="mt-2 text-2xs text-text-tertiary">In giallo il fatturato sotto il contratto dopo l’inizio dell’archivio e non ancora recuperato: se una fattura successiva copre la differenza (due quote in una fattura) il mese non è un errore.</p>
    </section>
  )
}

function Grandezza({ titolo, valore, fonte }: { titolo: string; valore: string; fonte: string }) {
  return (
    <div className="rounded-xl border border-border bg-background/40 p-3">
      <p className="text-2xs font-semibold text-text-secondary">{titolo}</p>
      <p className="text-xl font-bold text-text-primary tabular mt-0.5">{valore}</p>
      <p className="text-2xs text-text-tertiary mt-0.5">{fonte}</p>
    </div>
  )
}
