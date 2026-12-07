'use client'

import { useEffect, useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { toast } from 'sonner'
import {
  Link2, Plus, Trash2, Repeat, Package, CalendarRange, Play, Lock, Tag, Briefcase, Unlink, AlertTriangle, Check,
} from 'lucide-react'
import { formatCurrency } from '@/lib/utils'
import {
  currentMonth, monthSpan, scheduled,
  type Installment, type RevenueStream, type ScheduleSpec,
} from '@/lib/revenue'
import { canValidate, stateNote } from '@/lib/stream-validation'
import {
  addStream, updateStream, deleteStream,
  generateInstallments, addInstallment, updateInstallment, deleteInstallment, activateStream,
  collegaProgettoAccordo, scollegaProgettoAccordo, leggiRipartizione, progettiDelCliente,
  type RevCtx,
} from '@/app/actions/revenue'
import { Draft, Money } from './fields'
import { Ripartizione } from './Ripartizione'
import { CustomPlan } from './CustomPlan'

export type CatalogService = {
  id: string
  service_type: string
  service_subtype: string | null
  label: string
  standard_price: number | null
  price_unit: string
  area: string
}

/**
 * Lo stesso pannello serve due domande diverse: «quanto vale questo progetto»
 * e «quanto vale questo cliente». Cambia solo il perimetro — nel cliente i
 * contratti si raggruppano per progetto e si possono spostare.
 */
export type ContractScope =
  | { kind: 'project'; projectId: string; clientId: string | null }
  | { kind: 'client'; clientId: string }

const eur = (n: number) => formatCurrency(Math.round(n))

const STATUS_TONE: Record<string, string> = {
  bozza: 'bg-surface-active border-border-strong text-text-secondary',
  attivo: 'bg-success-dim border-success/40 text-success',
  sospeso: 'bg-warning-dim border-warning/40 text-warning',
  concluso: 'bg-info-dim border-info/40 text-info',
}

/** §343 — la voce del selettore che apre il campo libero, non un id di profilo. */
const ALTRO = '__altro__'

export function ContractsPanel({
  scope, streams, installments, services, profiles, projects, canEdit,
  defaultKind, defaultStart = null, defaultEnd = null, title, subtitle,
}: {
  scope: ContractScope
  streams: RevenueStream[]
  installments: Installment[]
  services: CatalogService[]
  profiles: { id: string; full_name: string }[]
  /** progetti del cliente: uno per gruppo, anche quelli ancora da quotare. Vuoto in scheda progetto. */
  projects: { id: string; name: string; status?: string }[]
  canEdit: boolean
  defaultKind: 'growth' | 'digital'
  defaultStart?: string | null
  defaultEnd?: string | null
  title?: string
  subtitle?: string
}) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [open, setOpen] = useState<string | null>(null)
  const [linking, setLinking] = useState(false)

  const byClient = scope.kind === 'client'

  const run = (fn: () => Promise<unknown>, ok?: string) => start(async () => {
    try { await fn(); if (ok) toast.success(ok); router.refresh() }
    catch (e) { toast.error(e instanceof Error ? e.message : 'Errore') }
  })

  /**
   * Un gruppo per progetto — **anche senza contratti**: un progetto attivo che
   * nessuno ha quotato è la cosa più importante da vedere qui, e mostrarlo solo
   * quando ha già una riga lo rendeva invisibile proprio quando serviva.
   * In coda gli accordi che un progetto non ce l'hanno (quote, consulenze).
   */
  const groups = useMemo(() => {
    if (!byClient) return [{ id: null as string | null, name: '', status: undefined as string | undefined, rows: streams }]
    // i progetti con le loro quote stanno nelle schede sopra: qui solo gli accordi che un progetto non ce l'hanno
    const known = new Set(projects.map(p => p.id))
    const loose = streams.filter(s => !s.project_id || !known.has(s.project_id))
    const storico = loose.length > 0 && loose.every(s => s.status === 'concluso')
    const out = loose.length ? [{ id: null as string | null, name: storico ? 'Senza progetto · storico' : 'Da collegare a un progetto', status: undefined as string | undefined, rows: loose }] : []
    return out
  }, [byClient, projects, streams])

  const addFromService = (svc: CatalogService | null, projectId: string | null) => {
    const isRecurring = svc ? svc.price_unit === 'mese' : defaultKind === 'growth'
    run(() => addStream({
      label: svc?.label ?? 'Nuova voce',
      project_id: projectId,
      client_id: scope.clientId,
      service_type: svc?.service_type ?? null,
      service_subtype: svc?.service_subtype ?? null,
      // il prezzo di listino è un default: resta «standard» finché non lo tocchi
      amount: svc?.standard_price ?? 0,
      price_source: svc?.standard_price != null ? 'standard' : 'custom',
      // il piano compensi segue il servizio, non il contenitore: un CRM dentro
      // un progetto growth resta digital, ed è quello che cambia le percentuali
      kind: svc ? (svc.area === 'digital' ? 'digital' : 'growth') : defaultKind,
      billing: isRecurring ? 'recurring' : 'one_off',
      start_date: defaultStart,
      end_date: isRecurring ? null : defaultEnd,
      status: 'bozza',
    }, { projectId, clientId: scope.clientId }), 'Voce aggiunta')
  }

  return (
    <section className="bg-surface border border-border rounded-2xl shadow-soft overflow-hidden">
      <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-border flex-wrap">
        <div>
          <h3 className="text-sm font-bold text-text-primary">{title ?? 'Servizi a contratto'}</h3>
          <p className="text-2xs text-text-tertiary mt-0.5">
            {subtitle ?? 'Una riga per servizio erogato: così si vede quale regge il margine'}
            <span className="text-text-tertiary"> · tutti gli importi sono IVA esclusa</span>
          </p>
        </div>
        {canEdit && !byClient && (
          <span className="flex items-center gap-2 flex-wrap">
            {scope.clientId && streams.length > 0 && (
              <button type="button" onClick={() => setLinking(v => !v)} disabled={pending} aria-expanded={linking}
                className="flex items-center gap-1.5 text-2xs font-semibold border border-border rounded-xl px-3 py-2 text-text-secondary hover:text-text-primary hover:bg-surface-hover press disabled:opacity-40">
                <Link2 className="w-3.5 h-3.5" />Collega progetto
              </button>
            )}
          </span>
        )}
      </div>

      {linking && scope.kind === 'project' && scope.clientId && streams.length > 0 && (
        <LinkProjectForm streams={streams} projectId={scope.projectId} clientId={scope.clientId} pending={pending} run={run} onClose={() => setLinking(false)} />
      )}

      {groups.length === 0 ? (
        <div className="p-5">
          <div className="text-center py-8 border border-dashed border-border rounded-xl">
            <p className="text-2xs text-text-tertiary">
              Nessun accordo. Aggiungine uno: servizio, importo e durata si scrivono qui.
            </p>
          </div>
        </div>
      ) : (
        <div className="divide-y divide-border/60">
          {groups.map(g => (
            <div key={g.id ?? 'none'}>
              {byClient && (
                <div className={`flex items-center gap-2 px-5 py-2.5 flex-wrap ${
                  g.id || g.rows.every(r => r.status === 'concluso') ? 'bg-background/40' : 'bg-warning-dim/40 border-y border-warning/30'
                }`}>
                  {g.id ? <Briefcase className="w-3.5 h-3.5 text-gold-text shrink-0" />
                        : <Unlink className="w-3.5 h-3.5 text-warning shrink-0" />}
                  {g.id ? (
                    <Link href={`/progetti/${g.id}?tab=economics`}
                      className="text-2xs font-semibold text-text-primary hover:text-gold-text truncate">
                      {g.name}
                    </Link>
                  ) : (
                    <span className={`text-2xs font-semibold ${g.rows.every(r => r.status === 'concluso') ? 'text-text-secondary' : 'text-warning'}`}>{g.name}</span>
                  )}
                  {g.status && g.status !== 'active' && (
                    <span className="text-2xs text-text-tertiary">· {PROJECT_STATUS[g.status] ?? g.status}</span>
                  )}
                  {/* un progetto attivo senza quotazione è la cosa da vedere per prima */}
                  {g.rows.length === 0 ? (
                    <span className="flex items-center gap-1 text-2xs font-semibold text-warning">
                      <AlertTriangle className="w-3 h-3 shrink-0" />da quotare
                    </span>
                  ) : (
                    <span className="text-2xs text-text-tertiary">
                      · {g.rows.length} vo{g.rows.length === 1 ? 'ce' : 'ci'}
                    </span>
                  )}
                  {canEdit && g.id && (
                    <span className="ml-auto">
                      <Add services={services} pending={pending} label="Accordo custom" compact
                        onAdd={svc => addFromService(svc, g.id)} />
                    </span>
                  )}
                  {!g.id && (
                    <span className="text-2xs text-text-secondary w-full mt-1">
                      {g.rows.every(r => r.status === 'concluso')
                        ? 'Accordi di prima di TwoBee OS: non hanno un progetto di riferimento e restano per lo storico.'
                        : 'Questi accordi non appartengono a nessun progetto attivo: collegali da «Dettagli», altrimenti il margine non li vede.'}
                    </span>
                  )}
                </div>
              )}

              {g.rows.length === 0 ? (
                <p className="px-5 py-3 text-2xs text-text-tertiary">
                  {byClient ? 'Nessuna quotazione su questo progetto: finché non c\u2019è, il lavoro non porta ricavo nel conto economico.'
                    : 'Nessun accordo su questo lavoro: finché non c\u2019è, non ci sono scadenze da fatturare.'}
                </p>
              ) : (
                <div className="divide-y divide-border/60">
                  {g.rows.map(s => (
                    <Row key={s.id} s={s} streams={streams} installments={installments}
                      profiles={profiles} projects={projects} canEdit={canEdit} byClient={byClient}
                      isOpen={open === s.id} toggle={() => setOpen(open === s.id ? null : s.id)}
                      ctx={{ projectId: s.project_id, clientId: scope.clientId }} run={run} />
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

const PROJECT_STATUS: Record<string, string> = {
  draft: 'bozza', on_hold: 'in pausa', completed: 'concluso', archived: 'archiviato',
}

/** I progetti collegati a un accordo, con la quota di ognuno e «Scollega»: si legge dal ponte, quindi vale uguale dalla scheda progetto e da quella cliente. */
function ProgettiCollegati({ streamId, clientId, currentProjectId, canEdit, pending, run }: {
  streamId: string; clientId: string | null; currentProjectId: string | null; canEdit: boolean; pending: boolean; run: (fn: () => Promise<unknown>, ok?: string) => void
}) {
  const [rows, setRows] = useState<{ id: string; name: string; percent: number | null }[] | null>(null)
  const [tick, setTick] = useState(0)
  useEffect(() => {
    let vivo = true
    void Promise.all([leggiRipartizione(streamId), clientId ? progettiDelCliente(clientId) : Promise.resolve([])]).then(([cov, ps]) => {
      if (!vivo) return
      const name = new Map(ps.map(p => [p.id, p.name]))
      setRows(cov.map(c => ({ id: c.project_id, name: name.get(c.project_id) ?? 'Progetto', percent: c.percent })))
    }).catch(() => vivo && setRows([]))
    return () => { vivo = false }
  }, [streamId, clientId, tick])
  if (!rows || rows.length < 2) return null
  return (
    <div className="sm:col-span-2 lg:col-span-3 rounded-xl border border-border bg-background/40 p-3">
      <p className="mb-2 text-2xs font-semibold text-text-secondary">Progetti collegati a questo accordo</p>
      <ul className="space-y-1.5">{rows.map(r => (
        <li key={r.id} className="flex flex-wrap items-center gap-2 text-xs text-text-primary">
          <span className="min-w-0 flex-1 truncate">{r.name}{r.id === currentProjectId && <span className="ml-1.5 text-2xs text-text-tertiary">(questo)</span>}</span>
          <span className="text-2xs text-text-secondary">{r.percent === null ? 'parti uguali' : r.percent === 0 ? 'incluso nel pacchetto' : `${r.percent}% del prezzo`}</span>
          {canEdit && <button type="button" disabled={pending}
            onClick={() => run(async () => { await scollegaProgettoAccordo(r.id, streamId); setTick(t => t + 1) }, 'Progetto scollegato dall\'accordo')}
            className="min-h-11 rounded-lg border border-border px-2.5 text-2xs font-semibold text-text-secondary hover:bg-surface-hover disabled:opacity-40">Scollega</button>}
        </li>))}</ul>
    </div>
  )
}

/** «Collega progetto»: un altro progetto dello stesso cliente rientra in questo accordo (quote uguali; le diverse si scrivono in Dettagli → Ripartizione). */
function LinkProjectForm({ streams, projectId, clientId, pending, run, onClose }: {
  streams: RevenueStream[]; projectId: string; clientId: string; pending: boolean; run: (fn: () => Promise<unknown>, ok?: string) => void; onClose: () => void
}) {
  const [streamId, setStreamId] = useState(streams[0]?.id ?? '')
  const [all, setAll] = useState<{ id: string; name: string; status: string | null }[] | null>(null)
  const [covered, setCovered] = useState<string[]>([projectId])
  const [pick, setPick] = useState('')
  const [incluso, setIncluso] = useState(true)
  const load = async (sid: string) => {
    setPick('')
    const [ps, cov] = await Promise.all([all ? Promise.resolve(all) : progettiDelCliente(clientId), sid ? leggiRipartizione(sid) : Promise.resolve([])])
    setAll(ps); setCovered([projectId, ...cov.map(c => c.project_id)])
  }
  useEffect(() => { void load(streamId) }, [])  // eslint-disable-line react-hooks/exhaustive-deps
  const choices = (all ?? []).filter(p => !covered.includes(p.id))
  const sel = 'mt-1 w-full min-h-11 rounded-xl border border-border-interactive bg-surface px-2 text-sm text-text-primary'
  return (
    <div className="border-b border-border bg-surface-hover/40 px-5 py-4 space-y-3">
      <p className="text-2xs text-text-secondary">Collega un altro progetto dello stesso cliente a questo accordo economico.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-2xs text-text-secondary">Accordo
          <select value={streamId} onChange={e => { setStreamId(e.target.value); void load(e.target.value) }} className={sel}>
            {streams.map(s => <option key={s.id} value={s.id}>{s.label}{s.billing === 'recurring' ? ' · mensile' : ''}</option>)}
          </select>
        </label>
        <label className="block text-2xs text-text-secondary">Progetto da collegare
          <select value={pick} onChange={e => setPick(e.target.value)} className={sel}>
            <option value="">{all === null ? 'Carico…' : choices.length ? 'Scegli un progetto' : 'Nessun altro progetto da collegare'}</option>
            {choices.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
      </div>
      <fieldset className="space-y-1.5">
        <legend className="text-2xs text-text-secondary">Come entra nell'accordo</legend>
        {[[true, 'Incluso nel pacchetto', "Il prezzo resta com'è (es. 1.200 €/mese): il progetto è già pagato dall'accordo e non ne divide l'importo."], [false, 'Dividi il prezzo', "L'importo si divide in parti uguali fra i progetti (quote diverse: Dettagli → Ripartizione)."]].map(([v, t, d]) => (
          <label key={String(v)} className="flex min-h-11 cursor-pointer items-start gap-2 rounded-xl border border-border bg-surface p-2.5">
            <input type="radio" name="come" checked={incluso === v} onChange={() => setIncluso(v as boolean)} className="mt-0.5" />
            <span className="text-2xs text-text-secondary"><span className="block text-sm font-medium text-text-primary">{t as string}</span>{d as string}</span>
          </label>))}
      </fieldset>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onClose} className="min-h-11 rounded-xl border border-border px-3 text-2xs text-text-secondary hover:bg-surface-hover">Annulla</button>
        <button type="button" disabled={!pick || !streamId || pending} onClick={() => run(async () => { await collegaProgettoAccordo(pick, streamId, undefined, incluso); onClose() }, "Progetto collegato all'accordo")}
          className="min-h-11 rounded-xl bg-gold px-3 text-2xs font-semibold text-on-gold disabled:opacity-40">Collega</button>
      </div>
    </div>
  )
}

/** §519 — un accordo si scrive a mano: il prezzo di listino non è più una porta d'ingresso. */
function Add({ services, pending, label, selectLabel, compact, onAdd }: {
  services: CatalogService[]
  pending: boolean
  label: string
  selectLabel?: string
  compact?: boolean
  onAdd: (svc: CatalogService | null) => void
}) {
  const pad = compact ? 'px-2 py-1' : 'px-2 py-2'
  return (
    <span className="flex items-center gap-2 flex-wrap">
      <button onClick={() => onAdd(null)} disabled={pending}
        className={`flex items-center gap-1.5 text-2xs font-semibold border border-border rounded-xl ${compact ? 'px-2 py-1' : 'px-3 py-2'} text-text-secondary hover:text-text-primary hover:bg-surface-hover press`}>
        <Plus className="w-3.5 h-3.5" />{label}
      </button>
    </span>
  )
}

function Row({
  s, streams, installments, profiles, projects, canEdit, byClient, isOpen, toggle, ctx, run,
}: {
  s: RevenueStream
  streams: RevenueStream[]
  installments: Installment[]
  profiles: { id: string; full_name: string }[]
  projects: { id: string; name: string }[]
  canEdit: boolean
  byClient: boolean
  isOpen: boolean
  toggle: () => void
  ctx: RevCtx
  run: (fn: () => Promise<unknown>, ok?: string) => void
}) {
  const [custom, setCustom] = useState<string | null>(null)
  /* §343 — il nome di un commerciale che nel tool non c'è. `null` = non si sta
     scrivendo; una stringa (anche vuota) = il campo è aperto. */
  const [libero, setLibero] = useState<string | null>(null)
  const rows = installments.filter(i => i.stream_id === s.id)
  const planned = scheduled(installments, s.id)
  const gap = Math.round((s.amount - planned) * 100) / 100
  const parent = s.activates_after_id ? streams.find(x => x.id === s.activates_after_id) : null

  return (
    <div className="px-5 py-3">
      <div className="flex items-center gap-2.5 flex-wrap">
        {s.billing === 'recurring'
          ? <Repeat className="w-4 h-4 text-success shrink-0" />
          : <Package className="w-4 h-4 text-accent shrink-0" />}

        <Draft value={s.label} disabled={!canEdit} label="Nome del servizio"
          onSave={v => run(() => updateStream(s.id, { label: v }, ctx))}
          className="flex-1 min-w-[140px] bg-transparent text-sm font-semibold text-text-primary border-b border-transparent focus:border-border-interactive outline-none" />

        <span className="flex items-center gap-1">
          <Money value={s.amount} disabled={!canEdit}
            onSave={v => run(() => updateStream(s.id, { amount: v, price_source: 'custom' }, ctx))} />
          <span className="text-2xs text-text-tertiary">{s.billing === 'recurring' ? '/mese' : 'totale'}</span>
        </span>

        <span className={`flex items-center gap-1 text-2xs ${s.price_source === 'standard' ? 'text-text-tertiary' : 'text-accent'}`}
          title={s.price_source === 'standard' ? 'Prezzo preso dal listino' : 'Prezzo negoziato con questo cliente'}>
          <Tag className="w-3 h-3 shrink-0" />{s.price_source === 'standard' ? 'listino' : 'custom'}
        </span>

        <select value={s.status} disabled={!canEdit} aria-label="Stato"
          onChange={e => run(() => updateStream(s.id, { status: e.target.value as never }, ctx))}
          className={`text-2xs font-semibold px-2 py-1 rounded-full border ${STATUS_TONE[s.status]}`}>
          <option value="bozza">bozza</option>
          <option value="attivo">attivo</option>
          <option value="sospeso">sospeso</option>
          <option value="concluso">concluso</option>
        </select>

        {canEdit && (
          <>
            <button onClick={toggle} aria-expanded={isOpen}
              className="text-2xs font-semibold text-gold-text hover:opacity-80">
              {isOpen ? 'Chiudi' : 'Dettagli'}
            </button>
            <button onClick={() => run(() => deleteStream(s.id, ctx), 'Voce eliminata')}
              aria-label={`Elimina ${s.label}`} className="text-text-tertiary hover:text-error">
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </>
        )}
      </div>

      {/* §306 — **una bozza mostra il suo importo e tace**, e quel silenzio è il
          difetto: non fa canone, non genera righe nel mese, non conta nel valore
          venduto del lavoro (§186). Chi la guarda vede un numero e ha ragione a
          credere che sia dentro i conti. Qui c'è scritto che non lo è, e il gesto
          per farlo entrare sta accanto alla frase. */}
      {s.status !== 'attivo' && !parent && stateNote(s.status) && (
        <div className={`mt-2 flex items-start gap-2 flex-wrap text-2xs rounded-xl px-3 py-2 border ${
          s.status === 'bozza' ? 'border-warning/40 bg-warning-dim' : 'border-border bg-background'}`}>
          <AlertTriangle className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
            s.status === 'bozza' ? 'text-warning' : 'text-text-tertiary'}`} aria-hidden="true" />
          <span className="text-text-secondary flex-1 min-w-[200px]">{stateNote(s.status)}</span>
          {s.status === 'bozza' && canEdit && (() => {
            const v = canValidate({ status: 'bozza', amount: s.amount })
            return v.can ? (
              <button onClick={() => run(() => activateStream(s.id, ctx), 'Accordo validato: da qui entra nei conti')}
                className="flex items-center gap-1 font-semibold text-success border border-success/40
                           rounded-lg px-2 py-1 press shrink-0">
                <Play className="w-3 h-3" aria-hidden="true" />Valida
              </button>
            ) : (
              <span className="text-text-tertiary shrink-0" title={v.how}>{v.why}</span>
            )
          })()}
        </div>
      )}

      {/* la manutenzione aspetta la fine del lavoro che la genera */}
      {parent && s.status === 'bozza' && (
        <div className="mt-2 flex items-center gap-2 flex-wrap text-2xs">
          <Lock className="w-3.5 h-3.5 text-text-tertiary shrink-0" />
          <span className="text-text-secondary">
            Si attiva alla chiusura di «{parent.label}»
            {parent.status === 'concluso' ? ' — concluso, è pronta' : ` — ora ${parent.status}`}
          </span>
          {parent.status === 'concluso' && canEdit && (
            <button onClick={() => run(() => activateStream(s.id, ctx), 'Manutenzione attivata')}
              className="flex items-center gap-1 font-semibold text-success border border-success/40 rounded-lg px-2 py-1">
              <Play className="w-3 h-3" />Attiva
            </button>
          )}
        </div>
      )}

      {isOpen && (
        <div className="mt-3 rounded-xl border border-border bg-background/40 p-3 space-y-3">
          <div className="grid gap-2 sm:grid-cols-4">
            {byClient && (
              <Field label="Progetto">
                <select value={s.project_id ?? ''} disabled={!canEdit} aria-label="Progetto"
                  onChange={e => run(() => updateStream(s.id, { project_id: e.target.value || null },
                    // si aggiorna anche il progetto di destinazione, non solo quello che lo perde
                    { ...ctx, projectId: e.target.value || s.project_id }), 'Contratto spostato')}
                  className={inp}>
                  <option value="">— senza progetto —</option>
                  {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </Field>
            )}
            <Field label="Tipo">
              <select value={s.kind} disabled={!canEdit} aria-label="Tipologia"
                onChange={e => run(() => updateStream(s.id, { kind: e.target.value as never }, ctx))}
                className={inp}>
                <option value="growth">Growth</option>
                <option value="digital">Digital</option>
              </select>
            </Field>
            <Field label="Fatturazione">
              <select value={s.billing} disabled={!canEdit} aria-label="Modalità"
                onChange={e => run(() => updateStream(s.id, { billing: e.target.value as never }, ctx))}
                className={inp}>
                <option value="recurring">Canone mensile</option>
                <option value="one_off">A corpo</option>
              </select>
            </Field>
            {s.billing === 'recurring' && (
              <Field label="Fattura ogni">
                {/* §528 — il lavoro resta mensile: qui si dice solo quando esce il documento */}
                <select value={s.invoice_every ?? 1} disabled={!canEdit} aria-label="Frequenza di fatturazione"
                  onChange={e => run(() => updateStream(s.id, { invoice_every: Number(e.target.value) as never }, ctx))} className={inp}>
                  <option value={1}>Ogni mese</option><option value={2}>Ogni 2 mesi</option><option value={3}>Ogni trimestre</option>
                  <option value={6}>Ogni semestre</option><option value={12}>Ogni anno</option>
                </select>
              </Field>
            )}
            <Field label="Inizio">
              <Draft type="date" value={s.start_date ?? ''} disabled={!canEdit} label="Inizio"
                onSave={v => run(() => updateStream(s.id, { start_date: v || null }, ctx))} className={inp} />
            </Field>
            <Field label="Fine">
              <Draft type="date" value={s.end_date ?? ''} disabled={!canEdit} label="Fine"
                onSave={v => run(() => updateStream(s.id, { end_date: v || null }, ctx))} className={inp} />
            </Field>
            <Field label="Pagamento">
              {/* come si paga, non solo quanto: è quello che il subappalto ricalca */}
              <Draft value={s.payment_terms ?? ''} label="Metodo di pagamento" className={inp}
                placeholder="30gg d.f.f.m." disabled={!canEdit}
                onSave={v => run(() => updateStream(s.id, { payment_terms: v || null }, ctx))} />
            </Field>
            <ProgettiCollegati streamId={s.id} clientId={ctx.clientId ?? null} currentProjectId={byClient ? null : (ctx.projectId ?? null)} canEdit={canEdit} pending={false} run={run} />
            {projects.length > 1 && (
              <div className="sm:col-span-2 lg:col-span-3"><Ripartizione stream={s} projects={projects} canEdit={canEdit} ctx={ctx} /></div>
            )}
            <Field label="Commerciale">
              {/* §343 — **chi porta un cliente può non avere un account.** Un
                  segnalatore, un partner, un consulente esterno esistono e
                  prendono la provvigione (§185 li legge già da
                  `sales_owner_name`), ma qui si poteva solo scegliere fra i
                  profili del tool: l'unico modo di registrarli era lasciare il
                  campo a «—», cioè dichiarare che il cliente non l'ha portato
                  nessuno — e la provvigione si divideva fra i soci. Un dato
                  falso per far stare una persona in un elenco che non la
                  contiene. */}
              <select value={s.sales_owner_id ?? (s.sales_owner_name ? ALTRO : '')}
                disabled={!canEdit} aria-label="Commerciale"
                onChange={e => {
                  const v = e.target.value
                  if (v === ALTRO) { setLibero(s.sales_owner_name ?? ''); return }
                  /* Uno dei due, mai tutti e due: due nomi sulla stessa riga
                     diventano due commerciali diversi a seconda di chi legge. */
                  run(() => updateStream(s.id,
                    { sales_owner_id: v || null, sales_owner_name: null }, ctx))
                  setLibero(null)
                }}
                className={inp}>
                <option value="">—</option>
                {profiles.map(p => <option key={p.id} value={p.id}>{p.full_name}</option>)}
                <option value={ALTRO}>Altro — scrivi il nome…</option>
              </select>

              {(libero !== null || s.sales_owner_name) && (
                <Draft value={libero ?? s.sales_owner_name ?? ''} disabled={!canEdit}
                  label="Nome del commerciale esterno" className={`${inp} mt-1.5`}
                  placeholder="Nome e cognome"
                  onSave={v => {
                    setLibero(null)
                    run(() => updateStream(s.id,
                      { sales_owner_name: v.trim() || null, sales_owner_id: null }, ctx),
                    v.trim() ? 'Commerciale esterno registrato' : 'Commerciale tolto')
                  }} />
              )}

              {/* §330 — il riferimento e la tasca sono due domande. Un lavoro
                  portato in tre ha comunque una persona che il cliente chiama,
                  e l'unico modo che il tool aveva di dividere la provvigione era
                  cancellare quel nome: un dato falso per far tornare un numero.
                  §343 — e la casella si vede che si preme: era una checkbox di
                  sistema con l'etichetta in grigio terziario, cioè identica a un
                  controllo spento. */}
              <button type="button" disabled={!canEdit}
                aria-pressed={!!s.sales_split}
                onClick={() => run(() => updateStream(s.id, { sales_split: !s.sales_split }, ctx),
                  s.sales_split ? 'Provvigione al commerciale' : 'Provvigione divisa fra i soci')}
                className={`flex items-start gap-2 mt-1.5 w-full text-left rounded-lg px-2 py-1.5 border press
                  disabled:opacity-40 disabled:cursor-not-allowed ${
                  s.sales_split
                    ? 'border-accent/40 bg-accent/10'
                    : 'border-border hover:bg-surface-hover'}`}>
                <span className={`w-3.5 h-3.5 rounded border shrink-0 mt-0.5 flex items-center justify-center ${
                  s.sales_split ? 'bg-accent border-accent' : 'border-border-strong bg-background'}`}>
                  {s.sales_split && <Check className="w-2.5 h-2.5 text-on-gold" strokeWidth={3} aria-hidden="true" />}
                </span>
                <span className={`text-2xs leading-snug ${s.sales_split ? 'text-accent' : 'text-text-secondary'}`}>
                  Provvigione divisa fra i soci — il commerciale resta il riferimento, la quota si
                  spartisce in parti uguali
                </span>
              </button>
            </Field>
            <Field label="Si attiva dopo">
              <select value={s.activates_after_id ?? ''} disabled={!canEdit} aria-label="Si attiva dopo"
                onChange={e => run(() => updateStream(s.id, { activates_after_id: e.target.value || null }, ctx))}
                className={inp}>
                <option value="">— subito —</option>
                {streams.filter(x => x.id !== s.id).map(x => <option key={x.id} value={x.id}>{x.label}</option>)}
              </select>
            </Field>
          </div>

          {s.billing === 'one_off' && (
            <div className="border-t border-border pt-3">
              <div className="flex items-center justify-between gap-2 flex-wrap mb-2">
                <span className="flex items-center gap-1.5 text-2xs font-semibold text-text-secondary">
                  <CalendarRange className="w-3.5 h-3.5" />Piano di fatturazione
                </span>
                {canEdit && (
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {/* suggerimenti: coprono i casi che tornano più spesso.
                        Quello che non ci sta si costruisce con «Su misura» */}
                    <Gen label="Unica" onClick={() => run(() => generateInstallments(s.id, {
                      mode: 'percent', percents: [100],
                      startMonth: (s.end_date ?? s.start_date ?? currentMonth()).slice(0, 8) + '01',
                    }, ctx), 'Piano generato')} />
                    <Gen label="50/50" onClick={() => run(() => generateInstallments(s.id, {
                      mode: 'percent', percents: [50, 50],
                      startMonth: (s.start_date ?? currentMonth()).slice(0, 8) + '01',
                    }, ctx), 'Piano generato')} />
                    <Gen label="40/30/30" onClick={() => run(() => generateInstallments(s.id, {
                      mode: 'percent', percents: [40, 30, 30],
                      startMonth: (s.start_date ?? currentMonth()).slice(0, 8) + '01',
                    }, ctx), 'Piano generato')} />
                    <Gen label="30% + 3 rate" onClick={() => run(() => generateInstallments(s.id, {
                      mode: 'deposit', depositPct: 30, count: 3,
                      startMonth: (s.start_date ?? currentMonth()).slice(0, 8) + '01',
                    }, ctx), 'Piano generato')} />
                    {s.start_date && s.end_date && (
                      <Gen label={`${monthSpan(s.start_date, s.end_date)} rate uguali`}
                        onClick={() => run(() => generateInstallments(s.id, {
                          mode: 'even', count: monthSpan(s.start_date!, s.end_date!), startMonth: s.start_date!.slice(0, 8) + '01',
                        }, ctx), 'Piano generato')} />
                    )}
                    <button onClick={() => setCustom(custom === s.id ? null : s.id)} aria-expanded={custom === s.id}
                      className="text-2xs font-semibold border border-gold/40 bg-gold-dim rounded-lg px-2 py-1 text-gold-text press">
                      Su misura
                    </button>
                  </div>
                )}
              </div>

              {custom === s.id && canEdit && (
                <CustomPlan
                  defaultMonth={(s.start_date ?? currentMonth()).slice(0, 7)}
                  onBuild={spec => { setCustom(null); run(() => generateInstallments(s.id, spec, ctx), 'Piano generato') }} />
              )}

              {rows.length === 0 ? (
                <p className="text-2xs text-text-tertiary">
                  Nessuna rata: senza piano questo lavoro non entra in nessun mese del conto economico.
                </p>
              ) : (
                <div className="space-y-1">
                  {rows.map(i => (
                    <div key={i.id} className="flex items-center gap-2 flex-wrap">
                      <Draft type="month" value={i.due_month.slice(0, 7)} disabled={!canEdit} label="Mese di competenza"
                        onSave={v => { if (v) run(() => updateInstallment(i.id, { due_month: `${v}-01` }, ctx)) }}
                        className="bg-background border border-border rounded-lg px-2 py-1 text-2xs text-text-secondary" />
                      <span className="text-2xs text-text-tertiary flex-1 min-w-[60px] truncate">{i.label}</span>
                      <Money value={i.amount} disabled={!canEdit} small
                        onSave={v => run(() => updateInstallment(i.id, { amount: v }, ctx))} />
                      <Toggle on={i.invoiced} label="Fatturata" disabled={!canEdit}
                        onClick={() => run(() => updateInstallment(i.id, { invoiced: !i.invoiced }, ctx))} />
                      <Toggle on={i.paid} label="Pagata" disabled={!canEdit}
                        onClick={() => run(() => updateInstallment(i.id, { paid: !i.paid }, ctx))} />
                      {canEdit && (
                        <button onClick={() => run(() => deleteInstallment(i.id, ctx))}
                          aria-label="Elimina rata" className="text-text-tertiary hover:text-error">
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  ))}
                  {canEdit && (
                    <button onClick={() => run(() => addInstallment(s.id, ctx), 'Rata aggiunta')}
                      className="flex items-center gap-1 text-2xs font-semibold text-gold-text hover:opacity-80 mt-1">
                      <Plus className="w-3 h-3" />Rata a mano
                    </button>
                  )}
                  {gap !== 0 && (
                    <p className={`text-2xs font-semibold ${gap > 0 ? 'text-warning' : 'text-error'}`}>
                      {gap > 0
                        ? `Mancano ${eur(gap)} da pianificare rispetto al totale del contratto`
                        : `Le rate superano il contratto di ${eur(-gap)}`}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

const inp = 'w-full bg-background border border-border rounded-lg px-2 py-1 text-2xs text-text-primary'

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="block text-2xs font-semibold text-text-secondary mb-1">{label}</span>
      {children}
    </label>
  )
}

function Gen({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button onClick={onClick}
      className="text-2xs font-semibold border border-border rounded-lg px-2 py-1 text-text-secondary hover:text-text-primary hover:bg-surface-hover press">
      {label}
    </button>
  )
}

function Toggle({ on, onClick, label, disabled }: { on: boolean; onClick: () => void; label: string; disabled?: boolean }) {
  return (
    <button onClick={onClick} disabled={disabled} aria-pressed={on} title={label}
      className={`text-2xs font-semibold px-2 py-1 rounded-lg border ${
        on ? 'bg-success-dim border-success/40 text-success' : 'border-border text-text-tertiary hover:bg-surface-hover'
      }`}>
      {label}
    </button>
  )
}
