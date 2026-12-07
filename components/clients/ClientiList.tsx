'use client'

import { useState, useEffect, useRef, useMemo, Fragment } from 'react'
import Link from 'next/link'
import {
  Plus, Search, Download, ExternalLink, Trash2,
  ChevronUp, ChevronDown, ChevronsUpDown,
  Pin, GripVertical, X, SlidersHorizontal,
  LayoutGrid, List, Calendar, TrendingUp, TrendingDown, Minus, PauseCircle,
  AlertTriangle, Loader2, EyeOff, GitBranch,
} from 'lucide-react'
import { formatCurrency, getPaymentBadge, clientName } from '@/lib/utils'
import type { ClientBilling } from '@/lib/client-billing'
import { needsQuote, segmentOf, isLead, SEGMENT_LABEL, SEGMENT_HINT, type ClientSegment } from '@/lib/clients'
import { pausedDays, paymentLabel } from '@/lib/clients'
import type { RiskResult } from '@/lib/risk'
import { createClient } from '@/lib/supabase/client'
import { toast } from 'sonner'
import { useRouter } from 'next/navigation'
import { setClientSegment } from '@/app/actions/clients'
import type { Client, PaymentStatus, ClientType, ClientLabel, Profile } from '@/lib/types/database'
import { NewClientModal } from './NewClientModal'
import { SUPER_ADMIN_EMAILS, canCreateClients } from '@/lib/permissions'
import { deleteClients, previewClientDeletion, type DeletionPreview } from '@/app/actions/delete-client'
import { OpportunitaAgent } from './OpportunitaAgent'
import type { Opportunity } from '@/lib/opportunita'
import { VoceSezione } from '@/components/workspace/VoceSezione'
import type { Sezione } from '@/lib/task-mood'

/**
 * §176/§177: l'economics del cliente, calcolata dai contratti dei progetti.
 * `clients.mrr` resta in colonna ma è un residuo: qui si mostra il vero.
 */
export type ClientEconomicsSummary = {
  /** somma dei canoni ricorrenti attivi */
  recurring: number
  /** valore dei lavori a corpo venduti */
  oneOff: number
  /** quanto di quei lavori deve ancora entrare */
  oneOffOpen: number
  contracts: number
  quoted: number
  /** c'è qualcosa da cui dedurre lo stato pagamenti? Senza, il badge mente */
  hasBilling: boolean
  /** righe del mese in corso ancora scoperte: è il dettaglio per progetto */
  unpaidCount: number
  unpaidAmount: number
  unpaidLabels: string[]
  /**
   * §326 — dove sta il ciclo dei soldi: pagato / da emettere fattura / non
   * pagato, con lo scaduto cumulativo. Nasce dalle fatture e dalle righe del
   * mese, cioè dalle stesse porte di Fatturazione e Banca.
   */
  billing?: ClientBilling
}

interface ClientiListProps {
  clients: Client[]
  /** chiave = id cliente. Vuoto per chi non vede i dati economici */
  economics?: Record<string, ClientEconomicsSummary>
  /**
   * §197: il rischio arriva calcolato dal server (`lib/risk.ts`), non dalla
   * colonna `clients.risk_score` — quella è ferma a zero da quando la 146 ha
   * droppato il motore. Tenerlo fuori dalla riga lo protegge anche dal
   * realtime, che fa `{...c, ...payload.new}` e riporterebbe il NULL.
   */
  risks?: Record<string, RiskResult>
  /** opportunità individuate dall'agente (solo chi vede i conti): `lib/opportunita.ts` */
  opportunita?: Opportunity[]
  currentProfile?: Profile
  /** Portale operativo: oscura MRR, pagamenti, export ed elimina — solo vista clienti attivi */
  hideEconomics?: boolean
}

type SortKey = 'company_name' | 'mrr' | 'client_type' | 'client_label' | 'payment_status' | 'contract_end' | 'risk_score'
type SortDir = 'asc' | 'desc'
const ALL = 'tutti'

const labelBadge: Record<string, string> = {
  stabile: 'bg-success/20 text-success',
  in_bilico: 'bg-warning/20 text-warning',
  pending: 'bg-warning/20 text-warning',
  lead: 'bg-info/20 text-info',
  perso: 'bg-error/20 text-error',
  partner: 'bg-gold/20 text-gold-text',
}
const labelIcon: Record<string, string> = {
  stabile: '✅', in_bilico: '⚠️', pending: '⏸️', lead: '🌱', perso: '❌', partner: '🤝',
}
const typeBadge: Record<string, string> = {
  growth: 'bg-gold/15 text-gold-text',
  digital: 'bg-info/15 text-info',
  growth_digital: 'bg-accent/15 text-accent',
}

type PortfolioTab = 'tutti' | 'growth' | 'digital' | 'growth_digital' | 'interni'
const PORTFOLIO_TABS: { key: PortfolioTab; label: string; emoji: string }[] = [
  { key: 'tutti',          label: 'Tutti',          emoji: '🗂️' },
  { key: 'growth',         label: 'Growth',         emoji: '📈' },
  { key: 'digital',        label: 'Digital',        emoji: '💻' },
  { key: 'growth_digital', label: 'Growth+Digital', emoji: '⚡' },
  { key: 'interni',        label: 'Interni',        emoji: '🏢' },
]

/** Il canone da mostrare: i contratti se ci sono, altrimenti niente da mostrare. */
const canone = (eco: ClientEconomicsSummary | undefined, c: Client) =>
  eco ? (eco.contracts > 0 ? eco.recurring : 0) : c.mrr

const SORT_LABELS: Record<SortKey, string> = {
  company_name: 'Nome',
  mrr: 'Canone mensile',
  client_type: 'Tipo',
  client_label: 'Label',
  payment_status: 'Pagamenti',
  contract_end: 'Scadenza contratto',
  risk_score: 'Rischio',
}

function RiskInfoTooltip() {
  return (
    <div className="relative group/tip inline-flex items-center" onClick={e => e.stopPropagation()}>
      <div className="w-3.5 h-3.5 rounded-full border border-border-strong text-text-secondary text-2xs font-bold flex items-center justify-center cursor-default select-none hover:border-gold/50 hover:text-gold-text transition-colors">i</div>
      <div className="pointer-events-none absolute left-0 top-full mt-2 w-60 bg-surface border border-border rounded-xl shadow-2xl opacity-0 group-hover/tip:opacity-100 transition-opacity z-[999] p-3.5 normal-case tracking-normal font-normal overflow-hidden">
        <div className="text-2xs font-bold text-text-primary mb-1">Come funziona il punteggio?</div>
        <div className="text-2xs text-text-secondary mb-3 leading-snug break-words">Score 0–100 per cliente. Più è alto, più è a rischio. Si aggiorna automaticamente.</div>
        <div className="space-y-1.5 mb-3">
          {([
            ['💳', 'Pagamenti in ritardo', '+10–30'],
            ['📊', 'KPI mensili in calo', '+8–20'],
            ['🎫', 'Ticket urgenti aperti', '+10–18'],
            ['📅', 'Scadenza contratto vicina', '+4–20'],
            ['🚦', 'Stato operativo', '+5–15'],
            ['🏷️', 'Label manuale', '±5–10'],
          ] as [string, string, string][]).map(([icon, label, pts]) => (
            <div key={label} className="flex items-center gap-2">
              <span className="shrink-0 text-2xs">{icon}</span>
              <span className="flex-1 text-2xs text-text-secondary">{label}</span>
              <span className="shrink-0 text-2xs text-text-tertiary tabular-nums">{pts}</span>
            </div>
          ))}
        </div>
        <div className="border-t border-border pt-2 grid grid-cols-3 gap-1 text-center">
          <div className="text-2xs font-bold text-success bg-success/10 rounded px-1 py-0.5">0–34 Basso</div>
          <div className="text-2xs font-bold text-warning bg-warning/10 rounded px-1 py-0.5">35–59 Medio</div>
          <div className="text-2xs font-bold text-error bg-error/10 rounded px-1 py-0.5">60+ Alto</div>
        </div>
      </div>
    </div>
  )
}

/**
 * §197: un punteggio si mostra solo se il motore ha avuto abbastanza segnali.
 * Quando non li ha, il badge non sparisce e non scrive zero — dice «n/d» e nel
 * tooltip elenca cosa gli manca. Un cliente senza storico e un cliente in
 * regola non devono avere la stessa faccia.
 */
function RiskBadge({ risk }: { risk?: RiskResult }) {
  if (!risk || risk.score == null) {
    if (!risk || (!risk.unknown.length && !risk.factors.length)) return null
    return (
      <span className="relative group/risk inline-flex items-center">
        <span className="inline-flex items-center gap-1 text-2xs font-bold px-1.5 py-0.5 rounded border cursor-default text-text-tertiary bg-surface-hover border-border">
          n/d
        </span>
        <span className="pointer-events-none absolute left-0 bottom-full mb-2 w-60 bg-surface border border-border rounded-xl p-3 shadow-2xl opacity-0 group-hover/risk:opacity-100 transition-opacity z-[999] text-left">
          <span className="block text-2xs font-bold text-text-primary mb-1.5">Rischio non valutabile</span>
          <span className="block text-2xs text-text-secondary">{risk.basis}</span>
        </span>
      </span>
    )
  }

  const score = risk.score
  const color = risk.band === 'alto' ? 'text-error bg-error/10 border-error/20'
    : risk.band === 'medio' ? 'text-warning bg-warning/10 border-warning/20'
    : 'text-success bg-success/10 border-success/20'
  const levelLabel = risk.band === 'alto' ? 'Alto rischio' : risk.band === 'medio' ? 'Rischio medio' : 'Basso rischio'
  const trend = risk.trend
  const TrendIcon = trend === 'peggiora' ? TrendingUp : trend === 'migliora' ? TrendingDown : Minus
  const trendColor = trend === 'peggiora' ? 'text-error' : trend === 'migliora' ? 'text-success' : 'text-text-secondary'
  const trendLabel = trend === 'peggiora' ? '↑ in peggioramento' : trend === 'migliora' ? '↓ in miglioramento' : '→ stabile'

  return (
    <span className="relative group/risk inline-flex items-center">
      <span className={`inline-flex items-center gap-1 text-2xs font-bold px-1.5 py-0.5 rounded border cursor-default ${color}`}>
        {score}
        <TrendIcon className={`w-2.5 h-2.5 ${trendColor}`} />
      </span>
      {/* Tooltip per riga */}
      <span className="pointer-events-none absolute left-0 bottom-full mb-2 w-64 bg-surface border border-border rounded-xl p-3 shadow-2xl opacity-0 group-hover/risk:opacity-100 transition-opacity z-[999] text-left">
        <div className="flex items-center justify-between mb-2">
          <span className={`text-2xs font-bold ${risk.band === 'alto' ? 'text-error' : risk.band === 'medio' ? 'text-warning' : 'text-success'}`}>{levelLabel}</span>
          <span className={`text-2xs ${trendColor}`}>{trendLabel}</span>
        </div>
        <div className="space-y-1.5">
          {risk.factors.map(f => (
            <div key={f.key} className="flex items-center justify-between gap-2">
              <span className="text-2xs text-text-secondary truncate" title={f.msg}>{f.msg}</span>
              <span className={`text-2xs font-bold shrink-0 ${f.score > 0 ? 'text-error' : f.score < 0 ? 'text-success' : 'text-text-tertiary'}`}>
                {f.score > 0 ? `+${f.score}` : f.score}
              </span>
            </div>
          ))}
          <div className="border-t border-border pt-1.5 flex items-center justify-between">
            <span className="text-2xs text-text-secondary">Score totale</span>
            <span className="text-2xs font-black text-text-primary">{score}/100</span>
          </div>
          {/* Quello che il motore non ha potuto guardare pesa quanto quello che ha guardato */}
          {risk.unknown.map(un => (
            <div key={un.key} className="flex items-center justify-between gap-2">
              <span className="text-2xs text-text-tertiary truncate" title={un.msg}>{un.msg}</span>
              <span className="text-2xs font-bold shrink-0 text-text-tertiary">n/d</span>
            </div>
          ))}
        </div>
      </span>
    </span>
  )
}

function SortIcon({ col, sortKey, sortDir }: { col: SortKey; sortKey: SortKey; sortDir: SortDir }) {
  if (col !== sortKey) return <ChevronsUpDown className="w-3 h-3 text-text-tertiary" />
  return sortDir === 'asc'
    ? <ChevronUp className="w-3 h-3 text-gold-text" />
    : <ChevronDown className="w-3 h-3 text-gold-text" />
}

function SortValue(c: Client, key: SortKey, eco?: ClientEconomicsSummary, risk?: RiskResult): string | number {
  if (key === 'company_name') return c.company_name.toLowerCase()
  // §176: si ordina per quello che si vede, cioè il canone dai contratti
  if (key === 'mrr') return eco ? canone(eco, c) : c.mrr
  if (key === 'client_type') return c.client_type ?? ''
  if (key === 'client_label') return c.client_label ?? ''
  if (key === 'payment_status') return c.payment_status
  if (key === 'contract_end') return c.contract_end ?? ''
  if (key === 'risk_score') return risk?.score ?? -1
  return ''
}

const STORAGE_PINS = 'twobee_pinned_clients'
const STORAGE_PIN_ORDER = 'twobee_pinned_order'

export function ClientiList({ clients: initialClients, currentProfile, hideEconomics = false, economics = {}, risks = {}, opportunita, voce }: ClientiListProps & { voce?: Sezione }) {
  const canSeeMrr = !hideEconomics && (!currentProfile || SUPER_ADMIN_EMAILS.includes(currentProfile.email) || ['admin', 'manager'].includes(currentProfile.app_role ?? ''))
  /* §317 — creare un cliente non è vedere i suoi numeri: il bottone non passa
     più da `hideEconomics`, che è il gate delle economics, ma dal ruolo. Stessa
     regola del server (`requireClientCreator`), da `lib/permissions.ts`. */
  const canChain = !!currentProfile && (SUPER_ADMIN_EMAILS.includes(currentProfile.email) || currentProfile.app_role === 'super_admin')
  const canCreateClient = !currentProfile || SUPER_ADMIN_EMAILS.includes(currentProfile.email) || canCreateClients(currentProfile.app_role)
  const showPayments = !hideEconomics
  /* §211 — una base sola per tutte le rotte della lista. Erano scritte a mano
     riga per riga, e le due sezioni in fondo — sospesi e persi — se l'erano
     dimenticata: dal workspace il link portava a /clienti, che il middleware
     rimbalza a /workspace. Un cliente sospeso che non si apre è la voce che
     serve di più a chi deve richiamarlo. */
  const base = hideEconomics ? '/workspace' : ''
  /* Stessa regola del server (`requireAdmin` in delete-client.ts): il manager
     vede i clienti ma non li elimina, quindi non deve nemmeno vedere le
     caselle — un cestino che risponde «permesso negato» è peggio di niente. */
  const canDelete = !hideEconomics && (!currentProfile || SUPER_ADMIN_EMAILS.includes(currentProfile.email) || currentProfile.app_role === 'admin')
  const [clients, setClients] = useState(initialClients)
  useEffect(() => { setClients(initialClients) }, [initialClients])
  const [search, setSearch] = useState('')

  // Realtime: aggiorna i clienti in lista appena cambiano su Supabase
  useEffect(() => {
    const supabase = createClient()
    const channel = supabase
      .channel('clients-realtime')
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'clients' }, (payload) => {
        setClients(prev => prev.map(c => c.id === payload.new.id ? { ...c, ...(payload.new as Client) } : c))
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'clients' }, (payload) => {
        setClients(prev => [...prev, payload.new as Client])
      })
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'clients' }, (payload) => {
        setClients(prev => prev.filter(c => c.id !== payload.old.id))
      })
      .subscribe()
    return () => { supabase.removeChannel(channel) }
  }, [])
  const [portfolioTab, setPortfolioTab] = useState<PortfolioTab>('tutti')
  const [filterPayment, setFilterPayment] = useState<PaymentStatus | typeof ALL>(ALL)
  const [filterType, setFilterType] = useState<ClientType | typeof ALL>(ALL)
  const [filterLabel, setFilterLabel] = useState<ClientLabel | typeof ALL>(ALL)
  const [filterMrrMin, setFilterMrrMin] = useState('')
  const [filterMrrMax, setFilterMrrMax] = useState('')
  const [showAdvanced, setShowAdvanced] = useState(false)
  const [sortKey, setSortKey] = useState<SortKey>('company_name')
  const [sortDir, setSortDir] = useState<SortDir>('asc')
  const [pinnedIds, setPinnedIds] = useState<string[]>([])
  const [pinOrder, setPinOrder] = useState<string[]>([])
  const [showModal, setShowModal] = useState(false)
  /** id in attesa di conferma: uno solo dal cestino di riga, N dalla selezione */
  const [pendingIds, setPendingIds] = useState<string[]>([])
  const [preview, setPreview] = useState<DeletionPreview | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [selected, setSelected] = useState<string[]>([])
  const [viewMode, setViewMode] = useState<'table' | 'grid'>('table')
  const dragRef = useRef<string | null>(null)
  const dragOverRef = useRef<string | null>(null)

  // Carica pin da localStorage
  useEffect(() => {
    try {
      const pins = JSON.parse(localStorage.getItem(STORAGE_PINS) ?? '[]') as string[]
      const order = JSON.parse(localStorage.getItem(STORAGE_PIN_ORDER) ?? '[]') as string[]
      setPinnedIds(pins)
      setPinOrder(order.length ? order : pins)
    } catch {}
  }, [])

  const savePins = (pins: string[], order: string[]) => {
    localStorage.setItem(STORAGE_PINS, JSON.stringify(pins))
    localStorage.setItem(STORAGE_PIN_ORDER, JSON.stringify(order))
  }

  const togglePin = (id: string) => {
    const isAlreadyPinned = pinnedIds.includes(id)
    const nextPins  = isAlreadyPinned ? pinnedIds.filter(p => p !== id) : [...pinnedIds, id]
    const nextOrder = isAlreadyPinned ? pinOrder.filter(p => p !== id) : [...pinOrder, id]
    setPinnedIds(nextPins)
    setPinOrder(nextOrder)
    savePins(nextPins, nextOrder)
  }

  const handleDragStart = (id: string) => { dragRef.current = id }
  const handleDragOver = (e: React.DragEvent, id: string) => {
    e.preventDefault()
    dragOverRef.current = id
  }
  const handleDrop = () => {
    const from = dragRef.current
    const to = dragOverRef.current
    if (!from || !to || from === to) return
    setPinOrder((prev) => {
      const next = [...prev]
      const fi = next.indexOf(from)
      const ti = next.indexOf(to)
      if (fi < 0 || ti < 0) return prev
      next.splice(fi, 1)
      next.splice(ti, 0, from)
      savePins(pinnedIds, next)
      return next
    })
    dragRef.current = null
    dragOverRef.current = null
  }

  const handleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))
    else { setSortKey(key); setSortDir('asc') }
  }

  const activeFilters = [
    filterType !== ALL, filterLabel !== ALL,
    filterPayment !== ALL, filterMrrMin !== '', filterMrrMax !== '',
  ].filter(Boolean).length

  const resetFilters = () => {
    setFilterType(ALL); setFilterLabel(ALL)
    setFilterPayment(ALL); setFilterMrrMin(''); setFilterMrrMax('')
    setSearch('')
  }

  const applyFilters = (list: Client[]) => list.filter((c) => {
    const matchSearch = c.company_name.toLowerCase().includes(search.toLowerCase())
    const matchPayment = filterPayment === ALL || c.payment_status === filterPayment
    const matchType = filterType === ALL || c.client_type === filterType
    const matchLabel = filterLabel === ALL || c.client_label === filterLabel
    const mrrValue = canone(economics[c.id], c)
    const matchMrrMin = filterMrrMin === '' || mrrValue >= parseFloat(filterMrrMin)
    const matchMrrMax = filterMrrMax === '' || mrrValue <= parseFloat(filterMrrMax)
    const matchPortfolio = portfolioTab === 'tutti' || (portfolioTab === 'interni' ? c.is_internal : c.client_type === portfolioTab)
    return matchSearch && matchPayment && matchType && matchLabel && matchMrrMin && matchMrrMax && matchPortfolio
  })

  const applySort = (list: Client[]) => [...list].sort((a, b) => {
    const va = SortValue(a, sortKey, economics[a.id], risks[a.id])
    const vb = SortValue(b, sortKey, economics[b.id], risks[b.id])
    const cmp = typeof va === 'number' && typeof vb === 'number'
      ? va - vb
      : String(va).localeCompare(String(vb))
    return sortDir === 'asc' ? cmp : -cmp
  })

  // Clienti persi: separati, non entrano nella lista principale né negli alert
  const lostClients = useMemo(() => clients.filter((c) => c.client_label === 'perso'), [clients])
  // §176: i fermi hanno il loro contenitore. Non sono persi — il rapporto è
  // vivo — ma non fatturano, quindi fuori dalla lista che alimenta i numeri
  const pausedClients = useMemo(() => clients.filter((c) => c.client_label === 'pending'), [clients])
  const activeClients = useMemo(
    () => clients.filter((c) => c.client_label !== 'perso' && c.client_label !== 'pending'), [clients])

  const allFiltered = useMemo(() => applyFilters(activeClients), [
    activeClients, search, filterPayment,
    filterType, filterLabel, filterMrrMin, filterMrrMax, portfolioTab,
  ])

  const pinnedClients = useMemo(
    () => pinOrder.map((id) => allFiltered.find((c) => c.id === id)).filter((c): c is Client => !!c),
    [pinOrder, allFiltered]
  )

  const unpinnedClients = useMemo(
    () => applySort(allFiltered.filter((c) => !pinnedIds.includes(c.id))),
    [allFiltered, pinnedIds, sortKey, sortDir]
  )

  // §178: chi ha davvero qualcosa da incassare — gli altri non possono essere
  // «scaduti», e l'avviso non deve nemmeno nascere
  const billingIds = useMemo(
    () => new Set(Object.entries(economics).filter(([, e]) => e.hasBilling).map(([id]) => id)),
    [economics])

  // §176: i totali leggono i contratti, non la colonna d'anagrafica
  const totalMrr = useMemo(
    () => allFiltered.reduce((s, c) => s + canone(economics[c.id], c), 0), [allFiltered, economics])
  const totalOneOff = useMemo(
    () => allFiltered.reduce((s, c) => s + (economics[c.id]?.oneOff ?? 0), 0), [allFiltered, economics])
  const totalOpen = useMemo(
    () => allFiltered.reduce((s, c) => s + (economics[c.id]?.oneOffOpen ?? 0), 0), [allFiltered, economics])
  /* §179: «da quotare» = nessun contratto venduto, punto. Prima il conteggio
     richiedeva anche un MRR d'anagrafica > 0 — un residuo storico — e quindi
     ne saltava metà: i clienti senza quel numero restavano fuori pur essendo
     esattamente nella stessa condizione. Gli interni non si quotano. */
  const toQuote = useMemo(
    () => allFiltered.filter(c => needsQuote(c, economics[c.id]?.contracts ?? 0)).length,
    [allFiltered, economics])

  /* §326 — l'ordine è quello in cui si guardano: prima chi compra, poi i giri,
     poi quello che facciamo per noi. */
  const SEGMENTS: ClientSegment[] = ['cliente', 'giro', 'interno']
  const SEGMENT_SHORT: Record<ClientSegment, string> = {
    cliente: 'Clienti', giro: 'Società collegate', interno: 'Interni TwoBee',
  }
  /* i lead hanno una sezione loro: un'idea di partenza, si sta per partire, ma non c'è ancora un accordo */
  type Banda = ClientSegment | 'lead'
  const BANDE: Banda[] = ['cliente', 'lead', 'giro', 'interno']
  const bandaOf = (c: Client): Banda => isLead(c) && segmentOf(c) === 'cliente' ? 'lead' : segmentOf(c)
  const segmentiPresenti = useMemo(
    () => new Set(allFiltered.map(bandaOf)).size, [allFiltered])

  /* §326 — lo scaduto di una sezione, per la banda. Passa dallo stesso
     `billing` delle righe: se la testata dicesse un totale che le righe sotto
     non fanno, si conterebbe a mano per capire chi ha ragione. */
  const sommaSegmento = (rows: Client[]) =>
    Math.round(rows.reduce((t, c) => t + (economics[c.id]?.billing?.overdue ?? 0), 0) * 100) / 100

  /* La selezione vive sugli id: se un cliente sparisce — eliminato qui, da un
     altro admin via realtime — esce da sé invece di restare a gonfiare il
     contatore di una barra che agisce su niente. */
  useEffect(() => {
    setSelected(prev => prev.filter(id => clients.some(c => c.id === id)))
  }, [clients])

  const toggleSelect = (id: string) =>
    setSelected(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id])

  const visibleIds = useMemo(
    () => [...pinnedClients, ...unpinnedClients].map(c => c.id), [pinnedClients, unpinnedClients])
  const allVisibleSelected = visibleIds.length > 0 && visibleIds.every(id => selected.includes(id))
  const toggleAllVisible = () => setSelected(prev => allVisibleSelected
    ? prev.filter(id => !visibleIds.includes(id))
    : Array.from(new Set([...prev, ...visibleIds])))

  /* Un cliente non è una riga d'anagrafica: sotto ci stanno progetti, task,
     contratti e chat, e cascatano tutti. Prima di chiedere conferma si va a
     contarli, così la conferma dice cosa costa davvero. */
  /* §326 — lo spostamento fra aree. Solo admin: cambiare area cambia i numeri
     (un interno esce dalle statistiche, §213), ed è la stessa porta che governa
     canone e dati fiscali. */
  const router = useRouter()
  const canMoveSegment = !hideEconomics
  const [moving, setMoving] = useState(false)
  const moveTo = async (seg: ClientSegment) => {
    setMoving(true)
    try {
      await setClientSegment(selected, seg)
      toast.success(`${selected.length} spostat${selected.length === 1 ? 'a' : 'e'} in «${SEGMENT_LABEL[seg]}»`)
      setSelected([])
      router.refresh()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Spostamento non riuscito')
    } finally { setMoving(false) }
  }

  const askDelete = async (ids: string[]) => {
    if (ids.length === 0) return
    setPendingIds(ids)
    setPreview(null)
    const p = await previewClientDeletion(ids)
    if (p.error) { toast.error(p.error); setPendingIds([]); return }
    setPreview(p)
  }

  const confirmDelete = async () => {
    const ids = pendingIds
    setDeleting(true)
    const { deleted, error } = await deleteClients(ids)
    setDeleting(false)
    if (error) { toast.error(error); return }
    setClients(prev => prev.filter(c => !ids.includes(c.id)))
    setSelected(prev => prev.filter(id => !ids.includes(id)))
    setPendingIds([])
    toast.success(deleted === 1 ? 'Cliente eliminato' : `${deleted} clienti eliminati`)
  }

  const exportCsv = () => {
    const headers = ['Azienda', 'Tipo', 'Label', 'Pacchetto', 'Canone/mese', 'Lavori a corpo', 'Da incassare', 'Stato', 'Pagamenti', 'Inizio', 'Fine']
    const rows = allFiltered.map((c) => {
      const e = economics[c.id]
      return [c.company_name, c.client_type, c.client_label,
        canone(e, c), e?.oneOff ?? 0, e?.oneOffOpen ?? 0,
        c.status, c.payment_status, c.contract_start, c.contract_end]
    })
    const csv = [headers, ...rows].map((r) => r.join(',')).join('\n')
    const blob = new Blob([csv], { type: 'text/csv' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = 'clienti-twobee.csv'
    a.click()
  }

  const ColHeader = ({ col, label }: { col: SortKey; label: string }) => (
    <th
      onClick={() => handleSort(col)}
      className="text-left px-4 py-3 text-xs font-semibold text-text-secondary uppercase tracking-wider cursor-pointer select-none hover:text-text-primary transition-colors"
    >
      <div className="flex items-center gap-1">
        {label}
        <SortIcon col={col} sortKey={sortKey} sortDir={sortDir} />
      </div>
    </th>
  )

  const ClientCard = ({ client, canSeeMrr, pinned, onPin }: {
    client: Client; canSeeMrr: boolean; pinned: boolean; onPin: () => void
  }) => {
    const daysLeft = client.contract_end
      ? Math.max(0, Math.round((new Date(client.contract_end).getTime() - Date.now()) / 86400000))
      : null
    const expiringSoon = daysLeft !== null && daysLeft < 30
    const eco = economics[client.id]
    const isSelected = selected.includes(client.id)

    return (
      <div className={`card-interactive bg-surface border rounded-2xl p-4 group flex flex-col gap-3 no-tap-highlight ${
        isSelected ? 'border-gold/50 ring-1 ring-gold/25' : 'border-border'}`}>
        {/* Top: avatar + nome + pin */}
        <div className="flex items-start gap-3">
          {canDelete && (
            <input type="checkbox" checked={isSelected} onChange={() => toggleSelect(client.id)}
              aria-label={`Seleziona ${clientName(client)}`}
              className={`accent-gold w-3.5 h-3.5 mt-1 shrink-0 cursor-pointer transition-opacity ${
                isSelected ? '' : 'opacity-0 group-hover:opacity-100 focus:opacity-100'}`} />
          )}
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-gold/20 to-gold/5 border border-gold/20 flex items-center justify-center text-base font-black text-gold-text shrink-0">
            {client.company_name[0].toUpperCase()}
          </div>
          <div className="flex-1 min-w-0">
            <Link href={`${base}/clienti/${client.id}`} className="font-bold text-text-primary hover:text-gold-text transition-colors text-sm leading-tight block truncate">
              {clientName(client)}
            </Link>
            <div className="flex items-center gap-1.5 mt-1 flex-wrap">
              <span className={`inline-flex items-center whitespace-nowrap text-2xs font-semibold px-1.5 py-0.5 rounded ${typeBadge[client.client_type ?? 'growth']}`}>
                {client.client_type === 'growth_digital' ? 'G+D' : (client.client_type ?? 'growth')}
              </span>
              <span className={`inline-flex items-center gap-1 whitespace-nowrap text-2xs font-semibold px-1.5 py-0.5 rounded ${labelBadge[client.client_label ?? 'stabile']}`}>
                {labelIcon[client.client_label ?? 'stabile']} {(client.client_label ?? 'stabile').replace('_', ' ')}
              </span>
              {client.is_internal && (
                <span className="inline-flex items-center whitespace-nowrap text-2xs font-semibold px-1.5 py-0.5 rounded bg-info/15 text-info">interno</span>
              )}
              {/* §213 — chi è fuori dal portale operativo si vede da qui: senza
                  badge bisognava aprire la scheda per sapere chi il team vede. */}
              {client.workspace_hidden && !hideEconomics && (
                <span title="Nascosto al portale operativo: non compare in elenco, ricerca, ad hoc, customer care né ticket"
                  className="inline-flex items-center gap-1 whitespace-nowrap text-2xs font-semibold px-1.5 py-0.5 rounded bg-surface-active text-text-secondary border border-border">
                  <EyeOff className="w-3 h-3" />fuori dal workspace
                </span>
              )}
            </div>
          </div>
          <button onClick={onPin} className={`shrink-0 transition-colors ${pinned ? 'text-gold-text' : 'text-text-tertiary hover:text-gold-text opacity-0 group-hover:opacity-100'}`}>
            <Pin className={`w-3.5 h-3.5 ${pinned ? 'fill-gold' : ''}`} />
          </button>
        </div>

        {/* Metriche */}
        <div className="grid grid-cols-2 gap-2">
          {canSeeMrr && (
            <div className="bg-surface rounded-lg p-2.5">
              <p className="text-2xs text-text-secondary uppercase tracking-wider mb-0.5">Canone</p>
              {eco && needsQuote(client, eco.contracts) ? (
                <p className="text-sm font-black text-warning">da quotare</p>
              ) : (
                <p className="text-sm font-black text-gold-text">{formatCurrency(canone(eco, client))}</p>
              )}
              <p className="text-2xs text-text-tertiary">
                {eco && eco.contracts > 0 ? `da ${eco.contracts} contratt${eco.contracts === 1 ? 'o' : 'i'}` : 'nessun contratto'}
              </p>
            </div>
          )}
          {canSeeMrr && eco && eco.oneOff > 0 && (
            <div className="bg-surface rounded-lg p-2.5">
              <p className="text-2xs text-text-secondary uppercase tracking-wider mb-0.5">A corpo</p>
              <p className="text-sm font-black text-accent">{formatCurrency(eco.oneOff)}</p>
              <p className="text-2xs text-text-tertiary">
                {eco.oneOffOpen > 0 ? `${formatCurrency(eco.oneOffOpen)} da incassare` : 'tutto incassato'}
              </p>
            </div>
          )}
        </div>

        {/* Pacchetto + pagamento + risk */}
        <div className="flex items-center gap-2 flex-wrap">
          {showPayments && (eco && !eco.hasBilling ? (
            <span className="text-2xs text-text-tertiary">nessuna scadenza</span>
          ) : (
            <span className={`text-2xs font-semibold px-2 py-0.5 rounded ${getPaymentBadge(client.payment_status)}`}>
              {paymentLabel(client.payment_status)}
            </span>
          ))}
          <RiskBadge risk={risks[client.id]} />
        </div>

        {/* Contratto */}
        {daysLeft !== null && (
          <div className="flex items-center gap-1.5 text-2xs">
            <Calendar className={`w-3 h-3 ${expiringSoon ? 'text-warning' : 'text-text-secondary'}`} />
            <span className={expiringSoon ? 'text-warning font-bold' : 'text-text-secondary'}>
              {daysLeft === 0 ? 'Contratto scaduto' : `${daysLeft}gg al rinnovo`}
            </span>
          </div>
        )}

        {/* Canali */}
        {client.active_channels.length > 0 && (
          <div className="flex gap-1 flex-wrap">
            {client.active_channels.slice(0, 3).map(ch => (
              <span key={ch} className="text-2xs bg-background border border-border px-1.5 py-0.5 rounded text-text-secondary">{ch}</span>
            ))}
            {client.active_channels.length > 3 && <span className="text-2xs text-text-secondary">+{client.active_channels.length - 3}</span>}
          </div>
        )}

        {/* Footer azioni */}
        <div className="flex items-center justify-between pt-1 border-t border-border mt-auto">
          <Link href={`${base}/clienti/${client.id}`}
            className="flex items-center gap-1 text-2xs text-text-secondary hover:text-gold-text transition-colors">
            <ExternalLink className="w-3 h-3" /> Apri scheda
          </Link>
          {canDelete && (
            <button onClick={() => askDelete([client.id])} aria-label={`Elimina ${clientName(client)}`}
              className="text-text-secondary hover:text-error transition-colors opacity-0 group-hover:opacity-100">
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    )
  }

  const ClientRow = ({ client, pinned }: { client: Client; pinned: boolean }) => {
    const eco = economics[client.id]
    const b = eco?.billing
    /* §326 — un progetto interno non fattura, per definizione. Ripetergli
        «nessuna scadenza» in due colonne accanto non è informazione: è la stessa
        assenza detta due volte, e nello screenshot occupava metà della riga.
        Nella colonna dei pagamenti resta il vuoto, e nell'altra si dice **perché**
        è vuoto — che è l'unica cosa che quelle righe hanno da dire. */
    const seg = segmentOf(client)
    const nonFattura = seg === 'interno'
    return (
    <tr
      key={client.id}
      draggable={pinned}
      onDragStart={pinned ? () => handleDragStart(client.id) : undefined}
      onDragOver={pinned ? (e) => handleDragOver(e, client.id) : undefined}
      onDrop={pinned ? handleDrop : undefined}
      className={`border-b border-border hover:bg-overlay/3 transition-colors group ${pinned ? 'cursor-grab active:cursor-grabbing' : ''} ${selected.includes(client.id) ? 'bg-gold/5' : ''}`}
    >
      {canDelete && (
        <td className="px-3 py-3.5 w-9">
          <input type="checkbox" checked={selected.includes(client.id)} onChange={() => toggleSelect(client.id)}
            aria-label={`Seleziona ${clientName(client)}`} className="accent-gold w-3.5 h-3.5 cursor-pointer" />
        </td>
      )}
      {/* Grip + pin */}
      <td className="px-2 py-3.5 w-8">
        <div className="flex items-center gap-1">
          {pinned && <GripVertical className="w-3.5 h-3.5 text-text-tertiary group-hover:text-text-secondary transition-colors" />}
          <button
            onClick={() => togglePin(client.id)}
            title={pinned ? 'Rimuovi dai fissati' : 'Fissa in cima'}
            className={`transition-colors ${pinned ? 'text-gold-text hover:text-gold-text/60' : 'text-text-tertiary hover:text-gold-text opacity-0 group-hover:opacity-100'}`}
          >
            {pinned ? <Pin className="w-3.5 h-3.5 fill-gold" /> : <Pin className="w-3.5 h-3.5" />}
          </button>
        </div>
      </td>
      <td className="px-4 py-3.5">
        <div className="flex items-center gap-2">
          {pinned && <span className="text-2xs text-gold-text bg-gold/10 border border-gold/20 px-1.5 py-0.5 rounded font-semibold">FISSATO</span>}
          <Link href={`${base}/clienti/${client.id}`} className="font-semibold text-text-primary hover:text-gold-text transition-colors text-sm">
            {clientName(client)}
          </Link>
        </div>
      </td>
      <td className="px-4 py-3.5">
        <span className={`inline-flex items-center whitespace-nowrap text-xs font-semibold px-2 py-0.5 rounded ${typeBadge[client.client_type ?? 'growth']}`}>
          {client.client_type === 'growth_digital' ? 'G+D' : (client.client_type ?? 'growth')}
        </span>
      </td>
      <td className="px-4 py-3.5">
        <span className={`inline-flex items-center gap-1 whitespace-nowrap text-xs font-semibold px-2 py-0.5 rounded ${labelBadge[client.client_label ?? 'stabile']}`}>
          {labelIcon[client.client_label ?? 'stabile']} {(client.client_label ?? 'stabile').replace('_', ' ')}
        </span>
      </td>
      <td className="px-4 py-3.5">
        <RiskBadge risk={risks[client.id]} />
      </td>
      <td className="px-4 py-3.5">
      </td>
      {canSeeMrr && (
        <td className="px-4 py-3.5" title={eco && eco.contracts > 0
          ? `Somma dei canoni attivi · ${eco.contracts} contratt${eco.contracts === 1 ? 'o' : 'i'}`
          : 'Nessun contratto nei progetti: il canone non è verificabile'}>
          {/* §326 — «da quotare» si chiede solo a chi può avere un contratto.
              GAV Sistemi è un giro di fatture e TwoBee è sé stessa: nessuno dei
              due avrà mai un canone, e l'etichetta metteva in cima alle cose da
              fare due righe che non si sarebbero chiuse mai. */}
          {nonFattura ? (
            <span className="text-2xs text-text-tertiary">—</span>
          ) : eco && needsQuote(client, eco.contracts) ? (
            <span className="text-2xs font-semibold text-warning">da quotare</span>
          ) : (
            <span className="text-sm font-bold text-gold-text">{formatCurrency(canone(eco, client))}</span>
          )}
          {/* i lavori a corpo non sono canone: si vedono, non si sommano */}
          {eco && eco.oneOff > 0 && (
            <span className="block text-2xs text-accent">
              + {formatCurrency(eco.oneOff)} a corpo
              {eco.oneOffOpen > 0 && (
                <span className="text-text-tertiary"> · {formatCurrency(eco.oneOffOpen)} da incassare</span>
              )}
            </span>
          )}
        </td>
      )}
      {showPayments && (
        <td className="px-4 py-3.5">
          {/* §326 — la colonna dei pagamenti è **quanto deve adesso**, non una
              parola. Il numero è lo scaduto cumulativo delle sue fatture, dalla
              stessa porta di Fatturazione (`isOpen`): se qui comparisse una
              cifra diversa dal «da incassare» di quella pagina, una delle due
              starebbe mentendo e non si saprebbe quale.
              Prima c'era `clients.payment_status` — una parola scritta dal cron
              — e sotto il solo scoperto **del mese in corso**: un credito di
              luglio non compariva da nessuna parte. */}
          {b && b.overdue > 0 ? (
            <>
              <span className="text-sm font-bold tabular text-error">{formatCurrency(b.overdue)}</span>
              <span className="block text-2xs text-text-tertiary">
                {b.overdueCount} fattur{b.overdueCount === 1 ? 'a' : 'e'} scadut{b.overdueCount === 1 ? 'a' : 'e'}
                {b.worstLate > 0 && ` · la più vecchia da ${b.worstLate} giorni`}
              </span>
            </>
          ) : b && b.open > 0 ? (
            <>
              <span className="text-sm font-bold tabular text-text-primary">{formatCurrency(b.open)}</span>
              <span className="block text-2xs text-text-tertiary">
                {b.openCount} fattur{b.openCount === 1 ? 'a' : 'e'} nei termini
              </span>
            </>
          ) : nonFattura ? (
            <span className="text-2xs text-text-tertiary">—</span>
          ) : b && b.state === 'nessuna_scadenza' ? (
            <span className="text-2xs text-text-tertiary" title={b.why}>nessuna scadenza</span>
          ) : (
            <span className="text-2xs text-success">niente da incassare</span>
          )}
          {/* Quello che non è ancora stato chiesto non è un credito: si vede,
              e si tiene separato dallo scaduto. */}
          {b && b.toInvoice > 0 && (
            <span className="block text-2xs text-warning mt-0.5">
              + {formatCurrency(b.toInvoice)} da fatturare
            </span>
          )}
        </td>
      )}
      {/* §326 — qui c'era «Settore», cioè il ramo merceologico: una parola che
          non fa decidere niente. Al suo posto il punto del ciclo dei soldi, con
          i tre stati che la Fatturazione e la Banca già conoscono. */}
      <td className="px-4 py-3.5">
        {nonFattura ? (
          <span className="text-2xs text-text-tertiary" title="Il valore non passa da una fattura: marchio nostro, scambio merce, permuta o accordo di altra natura">
            non fattura
          </span>
        ) : b ? (
          <span className={`inline-flex items-center whitespace-nowrap text-xs font-semibold px-2 py-0.5 rounded border ${
            b.tone === 'error' ? 'text-error border-error/40 bg-error/5'
              : b.tone === 'warning' ? 'text-warning border-warning/40 bg-warning/5'
              : b.tone === 'success' ? 'text-success border-success/40 bg-success/5'
              : 'text-text-tertiary border-border'}`} title={b.why}>
            {b.label}
          </span>
        ) : (
          <span className="text-xs text-text-tertiary">—</span>
        )}
      </td>
      <td className="px-4 py-3.5">
        <div className="flex items-center gap-3">
          <Link href={`${base}/clienti/${client.id}`} className="flex items-center gap-1 text-xs text-text-secondary hover:text-gold-text transition-colors">
            <ExternalLink className="w-3.5 h-3.5" /> Apri
          </Link>
          {!hideEconomics && (
            <button
              onClick={() => askDelete([client.id])}
              className="text-text-secondary hover:text-error transition-colors"
              title="Elimina cliente"
              aria-label={`Elimina ${clientName(client)}`}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </td>
    </tr>
    )
  }

  return (
    <div className="p-4 sm:p-6 space-y-4">
      {!hideEconomics && opportunita && <OpportunitaAgent items={opportunita} />}

      {/* Header */}
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl sm:text-3xl font-black text-text-primary font-heading">Clienti</h1>
          {voce && <VoceSezione sezione={voce} />}
          <p className="text-text-secondary text-sm mt-0.5">
            {allFiltered.length} clienti
            {canSeeMrr && (totalMrr > 0
              ? <> · canone <span className="text-gold-text font-semibold tabular">{formatCurrency(totalMrr)}</span>/mese</>
              : <> · <span className="text-text-tertiary">nessun canone a contratto</span></>)}
            {canSeeMrr && totalOneOff > 0 && (
              <> · a corpo <span className="text-accent font-semibold tabular">{formatCurrency(totalOneOff)}</span>
                {totalOpen > 0 && <span className="text-text-tertiary"> ({formatCurrency(totalOpen)} da incassare)</span>}</>
            )}
            {canSeeMrr && toQuote > 0 && (
              <span className="text-warning" title="Fatturano ma non hanno un contratto nei progetti: il canone non è verificabile">
                {' '}· {toQuote} da quotare
              </span>
            )}
          </p>
        </div>
        <div className="flex gap-2 flex-wrap">
          {/* Vista toggle */}
          <div className="flex border border-border rounded-lg overflow-hidden">
            <button onClick={() => setViewMode('table')}
              className={`px-2.5 py-2 transition-colors ${viewMode === 'table' ? 'bg-gold/10 text-gold-text' : 'text-text-secondary hover:text-text-primary'}`}
              title="Vista tabella">
              <List className="w-4 h-4" />
            </button>
            <button onClick={() => setViewMode('grid')}
              className={`px-2.5 py-2 transition-colors ${viewMode === 'grid' ? 'bg-gold/10 text-gold-text' : 'text-text-secondary hover:text-text-primary'}`}
              title="Vista card">
              <LayoutGrid className="w-4 h-4" />
            </button>
          </div>
          {!hideEconomics && (
            <button onClick={exportCsv} className="flex items-center gap-2 px-3 py-2 text-sm text-text-secondary border border-border rounded-xl hover:text-text-primary hover:border-border-strong transition-colors press">
              <Download className="w-4 h-4" /> <span className="hidden sm:inline">Export CSV</span>
            </button>
          )}
          {canChain && (
            <Link href="/economics/catena" className="flex items-center gap-2 px-4 py-2 text-sm font-semibold border border-border-interactive text-text-primary rounded-xl hover:bg-surface-hover transition-colors">
              <GitBranch className="w-4 h-4" aria-hidden /> <span className="hidden sm:inline">Raccorda tutto</span><span className="sm:hidden">Raccorda</span>
            </Link>
          )}
          {canCreateClient && (
            <button onClick={() => setShowModal(true)} className="flex items-center gap-2 px-4 py-2 text-sm font-bold bg-gold text-on-gold rounded-xl shadow-soft hover:bg-gold/90 transition-colors press">
              <Plus className="w-4 h-4" /> <span className="hidden sm:inline">Nuovo Cliente</span><span className="sm:hidden">Nuovo</span>
            </button>
          )}
        </div>
      </div>

      {/* Portfolio tabs */}
      <div className="flex gap-1 flex-wrap">
        {PORTFOLIO_TABS.map(tab => {
          const count = tab.key === 'tutti'
            ? activeClients.length
            : activeClients.filter(c => c.client_type === tab.key).length
          if (tab.key !== 'tutti' && count === 0) return null
          return (
            <button key={tab.key} onClick={() => setPortfolioTab(tab.key)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all ${
                portfolioTab === tab.key
                  ? tab.key === 'growth'         ? 'bg-gold/10 text-gold-text border-gold/30'
                  : tab.key === 'digital'        ? 'bg-info/10 text-info border-info/30'
                  : tab.key === 'growth_digital' ? 'bg-accent/10 text-accent border-accent/30'
                  : 'bg-overlay/5 text-text-primary border-overlay/10'
                  : 'bg-transparent text-text-secondary border-border hover:border-border-strong hover:text-text-primary'
              }`}>
              <span>{tab.emoji}</span>
              <span>{tab.label}</span>
              <span className={`text-2xs px-1.5 py-0.5 rounded-full font-bold ${portfolioTab === tab.key ? 'bg-overlay/10' : 'bg-surface-hover text-text-secondary'}`}>{count}</span>
            </button>
          )
        })}
      </div>

      {/* Barra ricerca + filtri */}
      <div className="flex flex-wrap items-center gap-2">
        {/* Ricerca */}
        <div className="relative flex-1 min-w-[160px] sm:flex-none">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-secondary" />
          <input
            type="text" placeholder="Cerca azienda..." value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="bg-surface border border-border rounded-xl pl-9 pr-4 py-2 text-sm text-text-primary placeholder:text-text-secondary focus:outline-none focus:border-gold/40 w-full sm:w-52"
          />
          {search && (
            <button onClick={() => setSearch('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-text-secondary hover:text-text-primary">
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Filtri rapidi */}
        <select value={filterType} onChange={(e) => setFilterType(e.target.value as ClientType | typeof ALL)}
          className="bg-surface border border-border rounded-lg px-3 py-2 text-sm text-text-primary focus:outline-none focus:border-gold/40">
          <option value={ALL}>Tutti i tipi</option>
          <option value="growth">Growth</option>
          <option value="digital">Digital</option>
        </select>

        <select value={filterLabel} onChange={(e) => setFilterLabel(e.target.value as ClientLabel | typeof ALL)}
          className="bg-surface border border-border rounded-lg px-3 py-2 text-sm text-text-primary focus:outline-none focus:border-gold/40">
          <option value={ALL}>Tutte le label</option>
          <option value="stabile">✅ Stabile</option>
          <option value="in_bilico">⚠️ In bilico</option>
          <option value="pending">⏸️ In pending</option>
          <option value="lead">🌱 Lead</option>
          <option value="perso">❌ Perso</option>
          <option value="partner">🤝 Partner</option>
        </select>

        {showPayments && (
          <select value={filterPayment} onChange={(e) => setFilterPayment(e.target.value as PaymentStatus | typeof ALL)}
            className="bg-surface border border-border rounded-lg px-3 py-2 text-sm text-text-primary focus:outline-none focus:border-gold/40">
            <option value={ALL}>Tutti i pagamenti</option>
            <option value="pagato">Pagato</option>
            <option value="in_attesa">Attesa pagamento</option>
            <option value="scaduto">Scaduto</option>
          </select>
        )}

        {/* Toggle filtri avanzati */}
        <button
          onClick={() => setShowAdvanced((v) => !v)}
          className={`flex items-center gap-2 px-3 py-2 text-sm border rounded-lg transition-colors ${showAdvanced || activeFilters > 0 ? 'border-gold/40 text-gold-text bg-gold/5' : 'border-border text-text-secondary hover:text-text-primary hover:border-border-strong'}`}
        >
          <SlidersHorizontal className="w-4 h-4" />
          Avanzati
          {activeFilters > 0 && <span className="bg-gold text-on-gold text-2xs font-bold w-4 h-4 rounded-full flex items-center justify-center">{activeFilters}</span>}
        </button>

        {activeFilters > 0 && (
          <button onClick={resetFilters} className="flex items-center gap-1 text-xs text-error hover:underline">
            <X className="w-3 h-3" /> Reset filtri
          </button>
        )}
      </div>

      {/* Filtri avanzati */}
      {showAdvanced && (
        <div className="bg-surface border border-border rounded-xl p-4 flex flex-wrap gap-4">
          <div>
            <label className="block text-xs text-text-secondary mb-1">Pacchetto</label>
          </div>
          {canSeeMrr && (
            <>
              <div>
                <label className="block text-xs text-text-secondary mb-1">Canone minimo (€)</label>
                <input
                  type="number" value={filterMrrMin} onChange={(e) => setFilterMrrMin(e.target.value)}
                  placeholder="0" className="bg-background border border-border rounded-lg px-3 py-2 text-sm text-text-primary focus:outline-none focus:border-gold/40 w-32"
                />
              </div>
              <div>
                <label className="block text-xs text-text-secondary mb-1">Canone massimo (€)</label>
                <input
                  type="number" value={filterMrrMax} onChange={(e) => setFilterMrrMax(e.target.value)}
                  placeholder="∞" className="bg-background border border-border rounded-lg px-3 py-2 text-sm text-text-primary focus:outline-none focus:border-gold/40 w-32"
                />
              </div>
            </>
          )}
          <div className="flex items-end">
            <div className="text-xs text-text-secondary bg-background border border-border rounded-lg px-3 py-2">
              <span className="text-text-primary font-semibold">{allFiltered.length}</span> risultati{canSeeMrr && <> · canone medio <span className="text-gold-text font-semibold">{formatCurrency(allFiltered.length ? totalMrr / allFiltered.length : 0)}</span></>}
            </div>
          </div>
        </div>
      )}

      {/* Ordinamento personalizzato info */}
      {pinnedClients.length > 0 && (
        <p className="text-xs text-text-secondary flex items-center gap-1.5">
          <Pin className="w-3 h-3 text-gold-text" />
          {pinnedClients.length} cliente{pinnedClients.length > 1 ? 'i' : ''} fissato{pinnedClients.length > 1 ? 'i' : ''} in cima · trascina per riordinare
        </p>
      )}

      {viewMode === 'table' ? (
        /* ── VISTA TABELLA ── */
        <div className="bg-surface border border-border rounded-card overflow-x-auto animate-fade-in">
          <table className="w-full min-w-[720px]">
            <thead>
              <tr className="border-b border-border">
                {canDelete && (
                  <th className="px-3 py-3 w-9">
                    <input type="checkbox" checked={allVisibleSelected} onChange={toggleAllVisible}
                      aria-label={allVisibleSelected ? 'Deseleziona tutti' : 'Seleziona tutti i clienti in lista'}
                      title={allVisibleSelected ? 'Deseleziona tutti' : 'Seleziona tutti i clienti in lista'}
                      className="accent-gold w-3.5 h-3.5 cursor-pointer" />
                  </th>
                )}
                <th className="px-2 py-3 w-8" />
                <ColHeader col="company_name" label="Azienda" />
                <ColHeader col="client_type" label="Tipo" />
                <ColHeader col="client_label" label="Label" />
                <th
                  onClick={() => handleSort('risk_score')}
                  className="text-left px-4 py-3 text-xs font-semibold text-text-secondary uppercase tracking-wider cursor-pointer select-none hover:text-text-primary transition-colors whitespace-nowrap"
                >
                  <div className="flex items-center gap-1.5">
                    AI Risk
                    <RiskInfoTooltip />
                    <SortIcon col="risk_score" sortKey={sortKey} sortDir={sortDir} />
                  </div>
                </th>
                {canSeeMrr && <ColHeader col="mrr" label="Canone" />}
                {showPayments && <ColHeader col="payment_status" label="Pagamenti" />}
                <th className="text-left px-4 py-3 text-xs font-semibold text-text-secondary uppercase tracking-wider whitespace-nowrap" title="Dove sta il ciclo dei soldi: pagato, da emettere fattura, non pagato. Le stesse porte di Fatturazione e Banca.">Fatturazione</th>
                <th className="px-4 py-3 w-24" />
              </tr>
            </thead>
            <tbody>
              {allFiltered.length === 0 && (
                <tr><td colSpan={12} className="px-5 py-12 text-center text-text-secondary text-sm">Nessun cliente trovato</td></tr>
              )}
              {pinnedClients.map((client) => (
                <ClientRow key={client.id} client={client} pinned />
              ))}
              {/* §326 — tre aree, non una lista sola. GAV Sistemi fattura davvero
                  ma non è un cliente: è un giro fra società collegate. Metroquadro,
                  Visionark e TwoBee non fatturano affatto: sono marchi e lavori
                  nostri. Tenerli in fila con gli altri fa due danni opposti — al
                  primo si chiede «da quotare» e non c'è niente da quotare, al
                  secondo si chiede lo stato dei pagamenti e non c'è nessun
                  pagamento. La testata compare solo quando c'è più di un'area:
                  su una lista di soli clienti sarebbe rumore. */}
              {BANDE.map(seg => {
                const rows = unpinnedClients.filter(c => bandaOf(c) === seg)
                if (!rows.length) return null
                return (
                  <Fragment key={seg}>
                    {(segmentiPresenti > 1 || pinnedClients.length > 0) && (
                      <tr>
                        {/* §326 — una banda, non un filetto. Il filetto con la
                            scritta in mezzo si legge come una riga di tabella
                            vuota, e infatti nello screenshot la prima anagrafica
                            sotto sembrava appartenere alla riga sopra. Qui la
                            sezione ha un bordo a sinistra, un conteggio e il suo
                            numero: si vede dov'è che comincia. */}
                        {/* §327 — più nette. Una banda che si distingue appena
                            dalle righe fa contare a occhio dove finisce una
                            sezione: adesso ha uno sfondo pieno, un bordo sopra
                            che chiude quella precedente e il nome in un chip
                            colorato per area. Il colore non decora — dice a
                            colpo d'occhio in quale delle tre stai leggendo. */}
                        <td colSpan={12} className={`px-4 py-2.5 border-t-2 border-l-4 bg-surface-active ${
                          seg === 'giro' ? 'border-l-orange border-t-orange/30'
                            : seg === 'lead' ? 'border-l-accent border-t-accent/30'
                            : seg === 'interno' ? 'border-l-info border-t-info/30'
                            : 'border-l-gold border-t-border-strong'}`}>
                          <div className="flex items-baseline gap-2 flex-wrap">
                            <span className={`inline-flex items-baseline gap-1.5 rounded-md px-2 py-0.5 text-2xs font-bold uppercase tracking-widest whitespace-nowrap ${
                              seg === 'giro' ? 'bg-orange-dim text-orange'
                                : seg === 'lead' ? 'bg-accent-dim text-accent'
                                : seg === 'interno' ? 'bg-info-dim text-info'
                                : 'bg-gold-dim text-gold-text'}`}>
                              {seg === 'cliente' && pinnedClients.length > 0 && segmentiPresenti === 1
                                ? 'Altri clienti'
                                : seg === 'lead' ? 'Lead' : SEGMENT_LABEL[seg]}
                              <span className="tabular font-semibold opacity-70">{rows.length}</span>
                            </span>
                            <span className="text-2xs text-text-tertiary truncate">{seg === 'lead' ? 'un’idea di partenza, stiamo per partire ma non c’è ancora un accordo' : SEGMENT_HINT[seg]}</span>
                            {/* Il numero che conta cambia da sezione a sezione:
                                per i clienti è quanto devono, per i giri quanto
                                è passato di lì, per gli interni non esiste. */}
                            {canSeeMrr && sommaSegmento(rows) > 0 && (
                              <span className="ml-auto text-2xs tabular text-text-tertiary whitespace-nowrap">
                                {seg === 'cliente' ? 'da incassare ' : 'aperto '}
                                <strong className="text-error">{formatCurrency(sommaSegmento(rows))}</strong>
                              </span>
                            )}
                          </div>
                        </td>
                      </tr>
                    )}
                    {rows.map(client => (
                      <ClientRow key={client.id} client={client} pinned={false} />
                    ))}
                  </Fragment>
                )
              })}
            </tbody>
          </table>
        </div>
      ) : (
        /* ── VISTA CARD GRID ── */
        <>
          {allFiltered.length === 0 && (
            <div className="text-center py-16 text-text-secondary text-sm">Nessun cliente trovato</div>
          )}
          {pinnedClients.length > 0 && (
            <div className="space-y-2 mb-4">
              <p className="text-2xs text-gold-text uppercase tracking-widest font-bold flex items-center gap-1.5">
                <Pin className="w-3 h-3 fill-gold" /> Fissati
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                {pinnedClients.map(c => <ClientCard key={c.id} client={c} canSeeMrr={canSeeMrr} pinned onPin={() => togglePin(c.id)} />)}
              </div>
            </div>
          )}
          {pinnedClients.length > 0 && unpinnedClients.length > 0 && (
            <div className="flex items-center gap-3 my-4">
              <div className="flex-1 h-px bg-surface-hover" />
              <span className="text-2xs text-text-secondary uppercase tracking-widest">Altri clienti</span>
              <div className="flex-1 h-px bg-surface-hover" />
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
            {unpinnedClients.map(c => <ClientCard key={c.id} client={c} canSeeMrr={canSeeMrr} pinned={false} onPin={() => togglePin(c.id)} />)}
          </div>
        </>
      )}

      {/* ── SEZIONE LOST ── (nascosta nel portale operativo: solo clienti attivi) */}
      {pausedClients.length > 0 && (
        <PausedSection clients={pausedClients} canSeeMrr={canSeeMrr} economics={economics} base={base}
          canDelete={canDelete} selected={selected} onToggle={toggleSelect} onDelete={id => askDelete([id])} />
      )}
      {!hideEconomics && lostClients.length > 0 && (
        <LostSection clients={lostClients} canSeeMrr={canSeeMrr} economics={economics} base={base}
          canDelete={canDelete} selected={selected} onToggle={toggleSelect} onDelete={id => askDelete([id])} />
      )}

      {/* Barra della selezione multipla: sta sopra tutto, così agisce anche su
          clienti selezionati in sezioni diverse senza doverli ritrovare */}
      {canDelete && selected.length > 0 && (
        <div className="fixed inset-x-4 bottom-4 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 z-40 flex items-center gap-3 bg-surface border border-border-strong rounded-2xl shadow-pop px-4 py-2.5 animate-slide-up">
          <span className="text-sm font-bold text-text-primary whitespace-nowrap">
            {selected.length} selezionat{selected.length === 1 ? 'o' : 'i'}
          </span>
          <button onClick={() => setSelected([])} className="text-xs text-text-secondary hover:text-text-primary transition-colors">
            Annulla
          </button>
          {/* §326 — spostare, non ricreare. Un'anagrafica che finisce nell'area
              sbagliata si correggeva solo dal database: da qui si sposta, e le
              due colonne (`is_internal` e `internal_kind`) si muovono insieme —
              scriverne una sola è il modo in cui Elettra Group è finita fra le
              società collegate senza che nessuno l'avesse deciso. */}
          {canMoveSegment && (
            <div className="flex items-center gap-1.5">
              <span className="text-2xs text-text-tertiary whitespace-nowrap">sposta in</span>
              {SEGMENTS.map(seg => (
                <button key={seg} disabled={moving}
                  onClick={() => moveTo(seg)}
                  title={SEGMENT_HINT[seg]}
                  className="text-2xs font-semibold border border-border rounded-lg px-2 py-1 text-text-secondary hover:text-text-primary hover:bg-surface-hover press disabled:opacity-40 whitespace-nowrap">
                  {SEGMENT_SHORT[seg]}
                </button>
              ))}
            </div>
          )}
          <button onClick={() => askDelete(selected)}
            className="ml-auto sm:ml-2 flex items-center gap-1.5 text-sm font-semibold bg-error-dim border border-error/40 text-error px-3 py-1.5 rounded-xl hover:bg-error/20 transition-colors press">
            <Trash2 className="w-3.5 h-3.5" /> Elimina
          </button>
        </div>
      )}

      {pendingIds.length > 0 && (
        <DeleteClientsModal
          names={clients.filter(c => pendingIds.includes(c.id)).map(clientName)}
          preview={preview}
          pending={deleting}
          onCancel={() => { if (!deleting) { setPendingIds([]); setPreview(null) } }}
          onConfirm={confirmDelete}
        />
      )}

      {showModal && (
        <NewClientModal
          onClose={() => setShowModal(false)}
          onCreated={(client) => {
            /* §211/§317 — nel workspace la lista arriva da `clients_workspace`,
               che azzera i numeri: il cliente appena creato torna dalla tabella
               piena, quindi lo si allinea invece di infilare colonne
               economiche nello stato del browser. */
            const row = hideEconomics
              ? { ...client, mrr: 0, payment_status: null, contract_start: null, contract_end: null } as unknown as Client
              : client
            setClients((prev) => [row, ...prev]); setShowModal(false)
          }}
        />
      )}
    </div>
  )
}

/**
 * La conferma dice cosa cade insieme al cliente, non solo che l'azione è
 * irreversibile: progetti, task, contratti e chat spariscono con lui, e chi
 * clicca deve vederlo prima, non scoprirlo dopo.
 */
function DeleteClientsModal({ names, preview, pending, onCancel, onConfirm }: {
  names: string[]
  preview: DeletionPreview | null
  pending: boolean
  onCancel: () => void
  onConfirm: () => void
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onCancel() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onCancel])

  const counts: [number, string, string][] = preview ? ([
    [preview.projects, 'progetto', 'progetti'],
    [preview.tasks, 'task', 'task'],
    [preview.contracts, 'contratto', 'contratti'],
    [preview.revenueLines, 'riga di conto economico', 'righe di conto economico'],
    [preview.channels, 'canale chat', 'canali chat'],
  ] as [number, string, string][]).filter(([n]) => n > 0) : []

  return (
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-scrim sm:p-4 animate-fade-in" onClick={onCancel}>
      <div onClick={e => e.stopPropagation()} role="dialog" aria-label="Conferma eliminazione"
        className="bg-surface border border-border rounded-t-2xl sm:rounded-2xl w-full max-w-md shadow-pop animate-slide-up pb-safe overflow-hidden">
        <div className="flex items-center gap-3 px-4 py-3 border-b border-border">
          <span className="w-9 h-9 rounded-xl bg-error-dim flex items-center justify-center shrink-0">
            <AlertTriangle className="w-4 h-4 text-error" />
          </span>
          <h2 className="text-base font-bold text-text-primary font-heading">
            {names.length === 1 ? 'Elimina cliente' : `Elimina ${names.length} clienti`}
          </h2>
        </div>

        <div className="p-4 space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {names.slice(0, 8).map(n => (
              <span key={n} className="text-2xs font-semibold bg-background border border-border text-text-primary px-2 py-0.5 rounded">{n}</span>
            ))}
            {names.length > 8 && <span className="text-2xs text-text-secondary self-center">+{names.length - 8} altri</span>}
          </div>

          {preview === null ? (
            <p className="flex items-center gap-2 text-xs text-text-secondary">
              <Loader2 className="w-3.5 h-3.5 animate-spin" /> Conto cosa viene eliminato…
            </p>
          ) : counts.length > 0 ? (
            <div className="bg-error-dim border border-error/30 rounded-xl p-3">
              <p className="text-2xs font-bold text-error uppercase tracking-wider mb-1.5">Sparisce anche</p>
              <ul className="space-y-0.5">
                {counts.map(([n, one, many]) => (
                  <li key={many} className="text-xs text-text-primary">
                    <span className="font-bold tabular">{n}</span> {n === 1 ? one : many}
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="text-xs text-text-secondary">Nessun progetto, contratto o chat collegato: si elimina solo l&apos;anagrafica.</p>
          )}

          <p className="text-2xs text-text-tertiary">L&apos;azione è irreversibile e non passa dal cestino.</p>
        </div>

        <div className="flex items-center gap-3 px-4 py-3 border-t border-border">
          <button onClick={onCancel} disabled={pending} className="text-sm text-text-secondary hover:text-text-primary disabled:opacity-40 press">
            Annulla
          </button>
          <button onClick={onConfirm} disabled={pending || preview === null}
            className="ml-auto flex items-center gap-1.5 text-sm font-semibold bg-error-dim border border-error/40 text-error px-4 py-2 rounded-xl hover:bg-error/20 disabled:opacity-40 press">
            {pending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
            {pending ? 'Elimino…' : 'Elimina'}
          </button>
        </div>
      </div>
    </div>
  )
}

/**
 * I clienti fermi. Aperto di default quando ce n'è qualcuno da più di due mesi:
 * un rapporto sospeso che nessuno guarda diventa un rapporto perso, e la
 * differenza la fa una telefonata fatta al momento giusto.
 */
function PausedSection({ clients, canSeeMrr, economics, canDelete, selected, onToggle, onDelete, base }: {
  base: string
  clients: Client[]; canSeeMrr: boolean; economics: Record<string, ClientEconomicsSummary>
  canDelete: boolean; selected: string[]; onToggle: (id: string) => void; onDelete: (id: string) => void
}) {
  const stale = clients.filter(c => (pausedDays(c.paused_at) ?? 0) > 60).length
  const [open, setOpen] = useState(stale > 0)
  // §176: anche qui il canone è quello dei contratti, non il residuo
  const pausedMrr = clients.reduce((s, c) => s + canone(economics[c.id], c), 0)

  return (
    <div className="border border-warning/30 rounded-card overflow-hidden">
      <button onClick={() => setOpen(v => !v)}
        className="w-full flex items-center justify-between px-5 py-3.5 bg-warning-dim/40 hover:bg-warning-dim transition-colors">
        <div className="flex items-center gap-3 flex-wrap">
          <span className="flex items-center gap-2 text-sm font-semibold text-text-primary">
            <PauseCircle className="w-4 h-4 text-warning" />Clienti in pending
          </span>
          <span className="text-xs bg-surface border border-border text-text-secondary px-2 py-0.5 rounded-full">{clients.length}</span>
          {canSeeMrr && (
            <span className="text-xs text-text-secondary">
              Canone sospeso: <span className="text-warning font-semibold">{formatCurrency(pausedMrr)}</span>
              <span className="text-text-tertiary"> (dai contratti)</span>
            </span>
          )}
          {stale > 0 && (
            <span className="text-xs text-warning font-semibold">
              {stale} fermi da oltre due mesi
            </span>
          )}
        </div>
        <ChevronDown className={`w-4 h-4 text-text-secondary transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="divide-y divide-border border-t border-border">
          {clients.map(c => {
            const d = pausedDays(c.paused_at)
            return (
              <div key={c.id} className={`flex items-center gap-3 px-5 py-3 transition-colors flex-wrap group ${
                selected.includes(c.id) ? 'bg-gold/5' : 'hover:bg-surface-hover'}`}>
                {canDelete && (
                  <input type="checkbox" checked={selected.includes(c.id)} onChange={() => onToggle(c.id)}
                    aria-label={`Seleziona ${clientName(c)}`} className="accent-gold w-3.5 h-3.5 cursor-pointer shrink-0" />
                )}
                <Link href={`${base}/clienti/${c.id}`} className="flex items-center gap-3 flex-1 min-w-[140px] hover:text-gold-text transition-colors">
                  <div className="w-7 h-7 rounded-lg bg-surface border border-border flex items-center justify-center text-xs font-black text-text-secondary shrink-0">
                    {c.company_name[0].toUpperCase()}
                  </div>
                  <span className="text-sm font-medium text-text-primary">{clientName(c)}</span>
                </Link>
                {canSeeMrr && (
                  (economics[c.id]?.contracts ?? 0) > 0
                    ? <span className="text-sm font-bold text-warning tabular">{formatCurrency(canone(economics[c.id], c))}</span>
                    : <span className="text-2xs text-text-tertiary">senza contratti</span>
                )}
                <span className={`text-xs ${d != null && d > 60 ? 'text-warning font-semibold' : 'text-text-tertiary'}`}>
                  {d == null ? 'da data ignota' : d === 0 ? 'da oggi' : `fermo da ${d} giorni`}
                </span>
                {canDelete && (
                  <button onClick={() => onDelete(c.id)} aria-label={`Elimina ${clientName(c)}`}
                    className="text-text-secondary hover:text-error transition-colors opacity-0 group-hover:opacity-100">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )
          })}
          <p className="px-5 py-2.5 text-2xs text-text-tertiary bg-surface">
            Le lavorazioni sono sospese: non entrano nell&apos;MRR attivo né nel conto economico, ma il rapporto
            resta e non conta come churn. Riportali a «stabile» quando ripartono.
          </p>
        </div>
      )}
    </div>
  )
}

function LostSection({ clients, canSeeMrr, economics, canDelete, onDelete, selected, onToggle, base }: {
  base: string
  clients: Client[]; canSeeMrr: boolean
  economics: Record<string, ClientEconomicsSummary>
  canDelete: boolean; onDelete: (id: string) => void
  selected: string[]; onToggle: (id: string) => void
}) {
  const [open, setOpen] = useState(false)
  // §176: il churn si misura su quello che fatturavano davvero, non
  // sull'anagrafica — un cliente perso senza contratti non ha portato via nulla
  const lostMrr = clients.reduce((s, c) => s + canone(economics[c.id], c), 0)

  return (
    <div className="border border-border rounded-card overflow-hidden">
      <button
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between px-5 py-3.5 bg-surface hover:bg-overlay/3 transition-colors"
      >
        <div className="flex items-center gap-3">
          <span className="text-sm font-semibold text-text-secondary">Clienti Persi</span>
          <span className="text-xs bg-surface border border-border text-text-secondary px-2 py-0.5 rounded-full">{clients.length}</span>
          {canSeeMrr && (
            <span className="text-xs text-text-secondary">
              Canone perso: <span className="text-error font-semibold">{formatCurrency(lostMrr)}</span>
              <span className="text-text-tertiary"> (dai contratti)</span>
            </span>
          )}
        </div>
        <ChevronDown className={`w-4 h-4 text-text-secondary transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <table className="w-full">
          <thead>
            <tr className="border-y border-border bg-surface">
              {canDelete && <th className="px-3 py-2.5 w-9" />}
              <th className="text-left px-5 py-2.5 text-xs font-semibold text-text-secondary uppercase tracking-wider">Azienda</th>
              <th className="text-left px-4 py-2.5 text-xs font-semibold text-text-secondary uppercase tracking-wider">Tipo</th>
              <th className="text-left px-4 py-2.5 text-xs font-semibold text-text-secondary uppercase tracking-wider">Pacchetto</th>
              {canSeeMrr && <th className="text-left px-4 py-2.5 text-xs font-semibold text-text-secondary uppercase tracking-wider">MRR</th>}
              <th className="text-left px-4 py-2.5 text-xs font-semibold text-text-secondary uppercase tracking-wider">Perso il</th>
              <th className="px-4 py-2.5 w-20" />
            </tr>
          </thead>
          <tbody>
            {clients.map((c) => (
              <tr key={c.id} className={`border-b border-border transition-colors group hover:opacity-100 ${
                selected.includes(c.id) ? 'bg-gold/5 opacity-100' : 'opacity-60 hover:bg-overlay/2'}`}>
                {canDelete && (
                  <td className="px-3 py-3 w-9">
                    <input type="checkbox" checked={selected.includes(c.id)} onChange={() => onToggle(c.id)}
                      aria-label={`Seleziona ${clientName(c)}`} className="accent-gold w-3.5 h-3.5 cursor-pointer" />
                  </td>
                )}
                <td className="px-5 py-3">
                  <Link href={`${base}/clienti/${c.id}`} className="flex items-center gap-2.5 hover:text-gold-text transition-colors">
                    <div className="w-7 h-7 rounded-lg bg-surface border border-border flex items-center justify-center text-xs font-black text-text-secondary shrink-0">
                      {c.company_name[0].toUpperCase()}
                    </div>
                    <span className="text-sm text-text-primary font-medium">{clientName(c)}</span>
                  </Link>
                </td>
                <td className="px-4 py-3">
                  <span className={`text-xs font-semibold px-2 py-0.5 rounded ${c.client_type === 'growth' ? 'bg-info/10 text-info' : 'bg-accent/10 text-accent'}`}>
                    {c.client_type}
                  </span>
                </td>
                {canSeeMrr && (
                  <td className="px-4 py-3 text-sm text-text-secondary">
                    {(economics[c.id]?.contracts ?? 0) > 0
                      ? formatCurrency(canone(economics[c.id], c))
                      : <span className="text-2xs text-text-tertiary">senza contratti</span>}
                  </td>
                )}
                <td className="px-4 py-3 text-xs text-text-secondary">
                  {c.contract_end ? new Date(c.contract_end).toLocaleDateString('it-IT') : '—'}
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2 justify-end opacity-0 group-hover:opacity-100 transition-opacity">
                    <Link href={`${base}/clienti/${c.id}`} className="text-xs text-text-secondary hover:text-gold-text transition-colors">
                      <ExternalLink className="w-3.5 h-3.5" />
                    </Link>
                    {canDelete && (
                      <button onClick={() => onDelete(c.id)} aria-label={`Elimina ${clientName(c)}`}
                        className="text-text-secondary hover:text-error transition-colors">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}
