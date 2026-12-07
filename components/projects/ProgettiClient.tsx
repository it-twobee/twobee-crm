'use client'

import { useState, useMemo, useEffect } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Plus, FolderKanban, Search, ChevronRight, Users } from 'lucide-react'
import { ProjectWizard } from './ProjectWizard'
import { ProjectGantt, type GanttLane } from './ProjectGantt'
import { countsInDelivery, type InternalKind } from '@/lib/clients'
import { progettoBreve } from '@/lib/task-board'
import { AREE, nellArea, type AreaFiltro } from '@/lib/area-persona'
import { VoceSezione } from '@/components/workspace/VoceSezione'
import type { TaskInCalendario } from '@/lib/task-calendario'
import type { Sezione } from '@/lib/task-mood'
import type {
  ServiceCatalogEntry, ProjectTemplate, ProjectTemplateNode,
  ProjectWorkstream, Milestone, Task, ClientLabel,
} from '@/lib/types/database'

type ProjectRow = { id: string; name: string; status: string; area: string; service_type: string; client_id: string; created_at: string }

// palette d'accento per progetto (token semantici, mai hex)
const ACCENTS = ['bg-gold', 'bg-info', 'bg-accent', 'bg-success', 'bg-orange', 'bg-warning']

const STATUS_BADGE: Record<string, string> = {
  draft: 'bg-surface-active text-text-tertiary',
  active: 'bg-success-dim text-success',
  on_hold: 'bg-warning-dim text-warning',
  completed: 'bg-info-dim text-info',
  archived: 'bg-surface-active text-text-tertiary',
}
const STATUS_LABEL: Record<string, string> = {
  draft: 'Bozza', active: 'Attivo', on_hold: 'In pausa', completed: 'Completato', archived: 'Archiviato',
}
const AREA_TONE: Record<string, string> = {
  marketing: 'text-accent', growth: 'text-gold-text', digital: 'text-info',
}
/* §358 — l'ordine è quello: growth, digital, marketing. Sta in
   `lib/area-persona.ts` insieme alla regola che sceglie quale parte selezionata,
   perché la stessa sequenza serve a tutte e due. */
const AREAS = AREE
// stati "in corso": una riga di calendario per ognuno, anche senza milestone datate
const LIVE_STATUSES = ['active', 'draft', 'on_hold']

const INTERNAL_KEY = '__internal__'
const FAR = '9999-12-31'
/** §487 — dove il browser ricorda «Le mie» o «Tutte» */
const VISTA_KEY = 'twobee-progetti-vista'
const DAY = 86400000
/** Sotto questa soglia il cliente è presidiato: niente badge. */
const QUIET_DAYS = 10

const isoToday = () => new Date().toISOString().slice(0, 10)
const dayDiff = (a: string, b: string) =>
  Math.round((new Date(a + 'T00:00:00').getTime() - new Date(b + 'T00:00:00').getTime()) / DAY)

/** Prima scadenza aperta, milestone o task nel calendario (§479): serve solo a ordinare le corsie. */
function nextOpen(items?: { status: string; due_date: string | null }[]) {
  let min: string | null = null
  for (const x of items ?? []) {
    if (x.due_date && x.status !== 'completata' && x.status !== 'completato' && (!min || x.due_date < min)) min = x.due_date
  }
  return min
}

/**
 * Quanto è fermo: giorni dall'ultima milestone passata e giorni alla prossima.
 * «Fermo» = nulla da almeno 10 giorni E nulla nei prossimi 10 — il caso in cui
 * un cliente esce dal radar senza che nessuna scadenza lo riporti dentro.
 */
function quietInfo(ms: { due_date: string | null }[]) {
  const today = isoToday()
  const dated = ms.map(m => m.due_date).filter((d): d is string => !!d).sort()
  const past = dated.filter(d => d < today)
  const future = dated.filter(d => d >= today)
  const sinceLast = past.length ? dayDiff(today, past[past.length - 1]) : null
  const untilNext = future.length ? dayDiff(future[0], today) : null
  const quiet = (sinceLast === null || sinceLast >= QUIET_DAYS) && (untilNext === null || untilNext > QUIET_DAYS)
  return { quiet, sinceLast, untilNext }
}

function quietBadge(info: ReturnType<typeof quietInfo>) {
  if (!info.quiet) return undefined
  const hard = info.sinceLast === null || info.sinceLast >= 30
  const tone = hard ? 'bg-error-dim border-error/40 text-error' : 'bg-warning-dim border-warning/40 text-warning'
  if (info.sinceLast === null) return {
    text: 'mai',
    tone,
    title: 'Mai una consegna datata',
    detail: `Nessuna scadenza né in passato né nei prossimi ${QUIET_DAYS} giorni: niente riporterà questo cliente nel calendario.`,
  }
  return {
    text: `fermo ${info.sinceLast}g`,
    tone,
    title: 'Cliente fermo',
    detail: `Ultima consegna (milestone o task nel calendario) ${info.sinceLast} giorni fa e ${info.untilNext === null ? 'nessuna in programma' : `la prossima tra ${info.untilNext} giorni`}: il chip compare quando non succede nulla da ${QUIET_DAYS} giorni e nulla è previsto nei prossimi ${QUIET_DAYS}.`,
  }
}

export function ProgettiClient({
  clients, profiles, services, templates, nodes, projects, workstreams, milestones, calTasks, initialClientId, openWizard,
  basePath = '/progetti', canCreate = true, voce, areaIniziale = '', milestoneMie = [], soloMieIniziale = false,
  taskInCalendario, taskInCalendarioMie = [],
}: {
  /** §479 — le task segnate per il calendario: restano nella loro milestone */
  taskInCalendario?: TaskInCalendario[]
  /** §479/§487 — quelle di cui chi guarda è assegnatario (`taskInCalendarioMie`) */
  taskInCalendarioMie?: string[]
  /** §351 — la riga sotto il titolo, solo nel portale operativo */
  voce?: Sezione
  /** §358 — l'area con cui si apre: quella di chi guarda, vuota per chi governa */
  areaIniziale?: AreaFiltro
  /** §487 — le milestone in cui chi guarda è incluso (`milestoneMie`) */
  milestoneMie?: string[]
  /** §487 — se il calendario parte da «Le mie»: sì per chi non governa */
  soloMieIniziale?: boolean
  clients: { id: string; name: string; client_label?: ClientLabel | null; is_internal?: boolean | null; internal_kind?: InternalKind | null }[]
  profiles: { id: string; full_name: string; app_role: string | null; avatar_url?: string | null }[]
  services: ServiceCatalogEntry[]
  templates: ProjectTemplate[]
  nodes: ProjectTemplateNode[]
  projects: ProjectRow[]
  workstreams?: ProjectWorkstream[]
  milestones?: Milestone[]
  calTasks?: Pick<Task, 'id' | 'milestone_id' | 'status' | 'parent_task_id'>[]
  initialClientId?: string
  openWizard?: boolean
  basePath?: string
  canCreate?: boolean
}) {
  const router = useRouter()
  const [wizard, setWizard] = useState(!!initialClientId || !!openWizard)
  const [q, setQ] = useState('')
  /* §358 — si apre sull'area di chi guarda (vuota per chi governa): la prima
     domanda di un manager growth non è «cosa fa la società», è «cosa faccio io».
     Resta un default: si cambia con un clic. */
  const [area, setArea] = useState<AreaFiltro>(areaIniziale)
  /* Ogni cambio di filtro riporta il calendario su oggi: le corsie cambiano
     sotto i piedi, e restare fermi a dicembre davanti a una griglia vuota fa
     sembrare che il filtro abbia cancellato tutto. */
  const [tornaAOggi, setTornaAOggi] = useState(0)
  const cambiaArea = (v: AreaFiltro) => { setArea(v); setTornaAOggi(n => n + 1) }
  /* §487 — «Le mie» o «Tutte». Il default viene dal ruolo, la scelta resta nel
     browser: si legge dopo il montaggio, perché sul server non c'è. */
  const [soloMie, setSoloMie] = useState(soloMieIniziale)
  useEffect(() => {
    try {
      const v = localStorage.getItem(VISTA_KEY)
      if (v === 'mie' || v === 'tutte') setSoloMie(v === 'mie')
    } catch { /* storage non disponibile: vale il default */ }
  }, [])
  const cambiaVista = (mie: boolean) => {
    setSoloMie(mie); setTornaAOggi(n => n + 1)
    try { localStorage.setItem(VISTA_KEY, mie ? 'mie' : 'tutte') } catch { /* resta per questa visita */ }
  }
  /* §341 — l'elenco in fondo era una griglia piatta di trenta schede in cui i
     progetti dello stesso cliente stavano sparsi: per sapere cosa c'è aperto su
     iCura bisognava scorrere tutto e tenerlo a mente. Il calendario qui sopra è
     già per cliente, e le due metà della pagina rispondevano alla stessa
     domanda in due ordini diversi. */
  const [projClient, setProjClient] = useState<string>('')
  const [grouped, setGrouped] = useState(true)

  const clientName = (id: string) => clients.find(c => c.id === id)?.name ?? '—'
  /* §234/§345 — dal workspace le rotte admin le rimbalza il middleware: la
     riga cliente del calendario porta alla scheda **dello stesso portale**. */
  const clientBase = basePath.startsWith('/workspace') ? '/workspace/clienti' : '/clienti'
  const serviceLabel = (st: string) => services.find(s => s.service_type === st)?.label ?? st

  // ── Calendario milestone globale: una corsia per cliente, progetti in tendina ──
  const wsById = useMemo(() => new Map((workstreams ?? []).map(w => [w.id, w])), [workstreams])
  const [openClients, setOpenClients] = useState<Record<string, boolean>>({})
  /* §518 — di base una corsia per progetto in corso; la vista per cliente resta a un tasto */
  const [perProgetto, setPerProgetto] = useState(true)
  const msByProject = useMemo(() => {
    const m = new Map<string, Milestone[]>()
    ;(milestones ?? []).forEach(ms => {
      if (!ms.due_date) return
      const arr = m.get(ms.project_id)
      if (arr) arr.push(ms)
      else m.set(ms.project_id, [ms])
    })
    m.forEach(arr => arr.sort((a, b) => (a.due_date! < b.due_date! ? -1 : 1)))
    return m
  }, [milestones])
  /** §479 — le task nel calendario, per progetto e in ordine di data */
  const tcByProject = useMemo(() => {
    const m = new Map<string, TaskInCalendario[]>()
    ;(taskInCalendario ?? []).forEach(t => {
      if (!t.due_date || !t.project_id) return
      const arr = m.get(t.project_id)
      if (arr) arr.push(t)
      else m.set(t.project_id, [t])
    })
    m.forEach(arr => arr.sort((a, b) => (a.due_date! < b.due_date! ? -1 : 1)))
    return m
  }, [taskInCalendario])
  const tcVisibili = useMemo(() => {
    if (!soloMie) return tcByProject
    const mie = new Set(taskInCalendarioMie)
    const m = new Map<string, TaskInCalendario[]>()
    tcByProject.forEach((arr, pid) => {
      const f = arr.filter(x => mie.has(x.id))
      if (f.length) m.set(pid, f)
    })
    return m
  }, [tcByProject, soloMie, taskInCalendarioMie])
  const msById = useMemo(() => new Map((milestones ?? []).map(m => [m.id, m])), [milestones])

  /** §487 — quelle che si disegnano: tutte, o solo quelle in cui sei incluso */
  const msVisibili = useMemo(() => {
    if (!soloMie) return msByProject
    const mie = new Set(milestoneMie)
    const m = new Map<string, Milestone[]>()
    msByProject.forEach((arr, pid) => {
      const f = arr.filter(x => mie.has(x.id))
      if (f.length) m.set(pid, f)
    })
    return m
  }, [msByProject, soloMie, milestoneMie])

  // Un gruppo per ogni cliente da presidiare, anche senza progetti: chi è fermo si
  // vede solo se la sua riga c'è. I progetti interni stanno in un gruppo a parte.
  const groups = useMemo(() => {
    /* §354 — il filtro area governa **anche** il calendario: era solo
       dell'elenco qui sotto, quindi scegliendo «growth» le bandierine sopra
       continuavano a mostrare tutto e le due metà della pagina rispondevano a
       due domande diverse. Stesso stato, un solo comando — che sta sia in
       testata al calendario sia nella barra dell'elenco. */
    /* §484 — l'area è un confine, anche per i progetti in cui sei dentro (§358
       li teneva sempre, e su chi è dentro a tutto il filtro non filtrava) */
    const live = projects.filter(p => LIVE_STATUSES.includes(p.status) && nellArea(p.area, area))
    const byClient = new Map<string, ProjectRow[]>()
    live.forEach(p => {
      const key = p.client_id ?? INTERNAL_KEY
      const arr = byClient.get(key)
      if (arr) arr.push(p)
      else byClient.set(key, [p])
    })
    const build = (id: string, name: string) => {
      /* §487 — con «Le mie» restano i progetti in cui hai almeno una milestone
         (o una task nel calendario, §479) */
      const ps = (byClient.get(id) ?? []).filter(p => !soloMie || msVisibili.has(p.id) || tcVisibili.has(p.id))
      const ms = ps.flatMap(p => msVisibili.get(p.id) ?? []).sort((a, b) => (a.due_date! < b.due_date! ? -1 : 1))
      const tc = ps.flatMap(p => tcVisibili.get(p.id) ?? [])
      /* «fermo» si misura su tutte le milestone del cliente, non sulle tue:
         un cliente su cui il team lavora non è fermo perché tu non ci sei.
         §479 — una task nel calendario è una consegna: conta anche lei. */
      const tutte = ps.flatMap(p => [...(msByProject.get(p.id) ?? []), ...(tcByProject.get(p.id) ?? [])])
      const prossima = (pid: string) => nextOpen([...(msVisibili.get(pid) ?? []), ...(tcVisibili.get(pid) ?? [])]) ?? FAR
      ps.sort((a, b) => (prossima(a.id) < prossima(b.id) ? -1 : 1))
      return { id, name, projects: ps, milestones: ms, taskInCalendario: tc, tutte }
    }
    /* persi, fermi, lead e società collegate non hanno un presidio da misurare
       (§328). §354 — con un'area scelta restano solo i clienti che in
       quell'area hanno davvero qualcosa: una riga «nessun progetto in corso»
       sotto il filtro «growth» direbbe una cosa falsa — il cliente i progetti
       ce li ha, solo non di quell'area. */
    const list = clients.filter(countsInDelivery).map(c => build(c.id, c.name))
      .filter(g => (!area && !soloMie) || g.projects.length > 0)
    // ordine da calendario: chi ha la prossima milestone aperta più vicina sta in cima
    return list.sort((a, b) => {
      const da = nextOpen([...a.milestones, ...a.taskInCalendario]) ?? FAR
      const db = nextOpen([...b.milestones, ...b.taskInCalendario]) ?? FAR
      return da === db ? a.name.localeCompare(b.name) : (da < db ? -1 : 1)
    })
  }, [projects, clients, msByProject, msVisibili, tcByProject, tcVisibili, area, soloMie]) // eslint-disable-line react-hooks/exhaustive-deps

  const lanes: GanttLane[] = useMemo(() => {
    const out: GanttLane[] = []
    if (perProgetto) {
      groups.forEach((g, i) => g.projects.forEach(p => {
        const pms = msVisibili.get(p.id) ?? []
        const ptc = tcVisibili.get(p.id) ?? []
        out.push({
          id: p.id, name: p.name,
          subtitle: `${g.name} · ${p.status === 'active' ? serviceLabel(p.service_type) : (STATUS_LABEL[p.status] ?? p.status)}`,
          accent: ACCENTS[i % ACCENTS.length], depth: 0, href: `${basePath}/${p.id}`,
          milestones: pms, taskInCalendario: ptc, badge: quietBadge(quietInfo([...pms, ...ptc])),
          emptyLabel: 'nessuna milestone datata',
        })
      }))
      return out
    }
    groups.forEach((g, i) => {
      const open = !!openClients[g.id]
      out.push({
        id: `client:${g.id}`,
        name: g.name,
        subtitle: g.projects.length
          ? `${g.projects.length} progett${g.projects.length === 1 ? 'o' : 'i'} in corso`
          : 'nessun progetto in corso',
        accent: ACCENTS[i % ACCENTS.length],
        depth: 0,
        // i progetti interni sono un raggruppamento, non un'anagrafica: non c'è
        // una scheda da aprire, e un link che non porta da nessuna parte è
        // peggio di un link assente (§211)
        href: g.id === INTERNAL_KEY ? null : `${clientBase}/${g.id}`,
        // da chiusa la riga cliente porta le milestone di tutti i suoi progetti;
        // da aperta le lascia alle righe figlie, per non disegnarle due volte
        milestones: open ? [] : g.milestones,
        taskInCalendario: open ? [] : g.taskInCalendario,
        toggle: g.projects.length
          ? { expanded: open, onToggle: () => setOpenClients(o => ({ ...o, [g.id]: !o[g.id] })) }
          : undefined,
        badge: g.projects.length
          ? quietBadge(quietInfo(g.tutte))
          : {
            text: '0 progetti', tone: 'bg-error-dim border-error/40 text-error',
            title: 'Nessun progetto in corso',
            detail: 'Il cliente è in anagrafica ma non ha progetti attivi, in bozza o in pausa. I progetti completati e archiviati non contano.',
          },
        emptyLabel: open ? '' : g.projects.length ? 'nessuna milestone datata' : 'nessun progetto in corso',
      })
      if (open) g.projects.forEach(p => {
        const pms = msVisibili.get(p.id) ?? []
        const ptc = tcVisibili.get(p.id) ?? []
        out.push({
          id: p.id,
          /* §354 — dentro la riga di un cliente il nome del cliente è già
             scritto sopra: ripeterlo su ogni progetto spendeva metà colonna per
             dirlo due volte, e il servizio — l'unica cosa che distingue due
             righe — finiva nei puntini. Stessa regola delle task (§346). */
          name: progettoBreve(p.name, g.name) || p.name,
          subtitle: p.status === 'active' ? serviceLabel(p.service_type) : (STATUS_LABEL[p.status] ?? p.status),
          depth: 1,
          href: `${basePath}/${p.id}`,
          milestones: pms,
          taskInCalendario: ptc,
          badge: quietBadge(quietInfo([...pms, ...ptc])),
        })
      })
    })
    return out
  }, [groups, openClients, perProgetto, msVisibili, tcVisibili]) // eslint-disable-line react-hooks/exhaustive-deps

  const quietCount = useMemo(() => groups.filter(g => !g.projects.length || quietInfo(g.tutte).quiet).length, [groups])
  const msCount = useMemo(() => groups.reduce((n, g) => n + g.milestones.length, 0), [groups])
  const tcCount = useMemo(() => groups.reduce((n, g) => n + g.taskInCalendario.length, 0), [groups])

  const wsName = (m: Milestone) => {
    const w = wsById.get(m.workstream_id)
    const p = projects.find(x => x.id === m.project_id)
    return [p?.name, w?.name].filter(Boolean).join(' · ') || null
  }
  /** §479 — dove sta la task: progetto · workstream · la milestone che la contiene */
  const taskCtx = (t: TaskInCalendario) => {
    const w = t.workstream_id ? wsById.get(t.workstream_id) : undefined
    const p = projects.find(x => x.id === t.project_id)
    const m = t.milestone_id ? msById.get(t.milestone_id) : undefined
    return [p?.name, w?.name, m?.title].filter(Boolean).join(' · ') || null
  }
  const openMilestone = (wsId: string, msId: string) => {
    const w = wsById.get(wsId)
    if (w) router.push(`${basePath}/${w.project_id}/workstream/${wsId}?ms=${msId}`)
  }

  const filtered = useMemo(() => projects.filter(p =>
    nellArea(p.area, area) &&
    (!projClient || (p.client_id ?? INTERNAL_KEY) === projClient) &&
    (!q || p.name.toLowerCase().includes(q.toLowerCase()) || clientName(p.client_id).toLowerCase().includes(q.toLowerCase())),
  ), [projects, area, projClient, q]) // eslint-disable-line react-hooks/exhaustive-deps

  /** §341 — i clienti che hanno davvero un progetto: un filtro con voci vuote
      fa premere per scoprire che non c'era niente. */
  const clientiConProgetti = useMemo(() => {
    const ids = Array.from(new Set(projects.map(p => p.client_id ?? INTERNAL_KEY)))
    return ids
      .map(id => ({ id, name: id === INTERNAL_KEY ? 'Progetti interni' : clientName(id) }))
      .sort((a, b) => a.name.localeCompare(b.name))
  }, [projects]) // eslint-disable-line react-hooks/exhaustive-deps

  /** §341 — l'elenco raggruppato: stesso ordine del calendario, per cliente. */
  const perCliente = useMemo(() => {
    const map = new Map<string, { id: string; name: string; items: typeof filtered }>()
    for (const p of filtered) {
      const id = p.client_id ?? INTERNAL_KEY
      const g = map.get(id)
      if (g) g.items.push(p)
      else map.set(id, { id, name: id === INTERNAL_KEY ? 'Progetti interni' : clientName(id), items: [p] })
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name))
  }, [filtered]) // eslint-disable-line react-hooks/exhaustive-deps

  const activeCount = projects.filter(p => p.status === 'active').length

  /* §354 — **niente colonna stretta.** Il calendario milestone è la cosa per cui
     si apre questa pagina, e in 1024px il nome di un progetto («iCura Impresa ·
     Digital · Sito web») arrivava ai puntini dopo tre parole, mentre a destra
     restava un mese e mezzo di griglia da guardare. Qui la larghezza è quella
     della pagina. */
  return (
    <div className="max-w-none p-4 sm:p-6 space-y-5">
      {/* header */}
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-text-primary font-heading">Progetti</h1>
          {voce && <VoceSezione sezione={voce} />}
          <p className="text-sm text-text-secondary mt-1">
            <span className="tabular font-semibold text-text-primary">{projects.length}</span> totali ·{' '}
            <span className="tabular font-semibold text-success">{activeCount}</span> attivi
          </p>
        </div>
        {canCreate && (
          <button onClick={() => setWizard(true)}
            className="flex items-center gap-1.5 text-sm font-semibold bg-gold text-on-gold px-4 py-2.5 rounded-xl press btn-gold">
            <Plus className="w-4 h-4" />Nuovo progetto
          </button>
        )}
      </div>

      {/* Calendario milestone globale: una riga per cliente, progetti nella tendina */}
      <ProjectGantt
        title={perProgetto ? 'Calendario milestone · per progetto' : 'Calendario milestone · per cliente'}
        lanes={lanes}
        headerNote={<><button type="button" onClick={() => setPerProgetto(v => !v)} aria-pressed={perProgetto} className="mx-1 rounded-lg border border-border-interactive px-2 py-0.5 text-2xs font-semibold text-text-secondary hover:bg-surface-hover">{perProgetto ? 'Raggruppa per cliente' : 'Una corsia per progetto'}</button>· {perProgetto ? `${lanes.length} progetti` : `${groups.length} clienti`} · {msCount} milestone{tcCount > 0 && <> · {tcCount} task in calendario</>}{quietCount > 0 && <span className="text-warning font-semibold"> · {quietCount} fermi</span>}</>}
        headerHint={{
          title: 'Clienti nel calendario',
          detail: `Ogni cliente attivo ha una riga, anche senza progetti. I quadrati sono task messe nel calendario: restano dentro la loro milestone. «Fermi» sono quelli senza consegne da ${QUIET_DAYS} giorni e senza nulla in programma nei prossimi ${QUIET_DAYS}. Persi, sospesi, lead e società collegate non compaiono.`,
        }}
        tasks={calTasks ?? []}
        profiles={profiles as { id: string; full_name: string; avatar_url: string | null }[]}
        onOpenMilestone={openMilestone}
        milestoneContext={wsName}
        taskContext={taskCtx}
        /* §345 — dal riquadro in hover si esce: il titolo apre la milestone,
           la riga «Progetto · Workstream» apre il progetto. */
        milestoneHref={m => {
          const w = wsById.get(m.workstream_id)
          return w ? `${basePath}/${w.project_id}/workstream/${w.id}?ms=${m.id}` : null
        }}
        contextHref={m => (m.project_id ? `${basePath}/${m.project_id}` : null)}
        emptyHint={soloMie
          ? 'Nessuna milestone in cui sei incluso — responsabile, o con una task dentro — e nessuna tua task nel calendario. In «Tutte» vedi quelle del team.'
          : 'Nessun cliente attivo: il calendario mostra una riga per cliente e i progetti in corso nella tendina.'}
        /* §354 — 320 e non 260: con «Cliente · Area · Servizio» il nome del
           progetto arrivava ai puntini dopo tre parole. Qui ci sta intero, e
           accanto resta posto per il badge dei fermi. */
        labelWidth={320}
        headerControls={<><VistaPicker soloMie={soloMie} onChange={cambiaVista} /><AreaPicker value={area} onChange={cambiaArea} /></>}
        vaiAOggi={tornaAOggi}
      />

      {/* toolbar filtri */}
      <div className="flex items-center gap-2 flex-wrap">
        <div className="relative flex-1 min-w-[180px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-tertiary" />
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Cerca progetto o cliente…"
            className="w-full bg-surface border border-border-interactive rounded-xl pl-9 pr-3 py-2 text-sm text-text-primary" />
        </div>
        <AreaPicker value={area} onChange={cambiaArea} />
        {/* §341 — il cliente come filtro: l'elenco è lungo trenta schede, e la
            domanda che ci si porta è quasi sempre «cosa c'è aperto su questo». */}
        <select value={projClient} onChange={e => setProjClient(e.target.value)}
          aria-label="Filtra i progetti per cliente"
          className="bg-surface border border-border-interactive rounded-xl px-3 py-2 text-2xs text-text-primary shrink-0 max-w-[190px]">
          <option value="">Tutti i clienti</option>
          {clientiConProgetti.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <button onClick={() => setGrouped(g => !g)}
          aria-pressed={grouped}
          title={grouped ? 'Mostra come elenco unico' : 'Raggruppa per cliente'}
          className={`flex items-center gap-1.5 text-2xs font-semibold px-3 py-2 rounded-xl border shrink-0 press ${
            grouped ? 'border-gold bg-gold-dim text-gold-text' : 'border-border text-text-secondary hover:text-text-primary'}`}>
          <Users className="w-3.5 h-3.5" aria-hidden="true" />per cliente
        </button>
        {(q || area || projClient) && (
          <button onClick={() => { setQ(''); setArea(''); setProjClient('') }}
            className="text-2xs font-semibold text-text-secondary hover:text-text-primary shrink-0">Azzera</button>
        )}
      </div>

      {/* lista */}
      {filtered.length === 0 ? (
        <div className="text-center py-16 border border-dashed border-border rounded-2xl animate-fade-in">
          <FolderKanban className="w-9 h-9 text-text-tertiary mx-auto mb-3" />
          <p className="text-sm text-text-secondary">{projects.length === 0 ? (canCreate ? 'Nessun progetto. Creane uno con il wizard.' : 'Nessun progetto assegnato.') : 'Nessun risultato per i filtri.'}</p>
        </div>
      ) : grouped ? (
        <div className="space-y-4 animate-fade-in">
          {perCliente.map(g => (
            <section key={g.id}>
              <div className="flex items-baseline gap-2 mb-2 px-1">
                <h2 className="text-sm font-bold text-text-primary">{g.name}</h2>
                <span className="text-2xs text-text-tertiary tabular">
                  {g.items.length} progett{g.items.length === 1 ? 'o' : 'i'}
                </span>
                {g.items.some(p => p.status === 'active') && (
                  <span className="text-2xs text-success tabular">
                    · {g.items.filter(p => p.status === 'active').length} attiv{g.items.filter(p => p.status === 'active').length === 1 ? 'o' : 'i'}
                  </span>
                )}
              </div>
              <div className="grid gap-2.5 sm:grid-cols-2">
                {g.items.map(p => <ProjectCard key={p.id} p={p} basePath={basePath} clientName={clientName} serviceLabel={serviceLabel} showClient={false} />)}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <div className="grid gap-2.5 sm:grid-cols-2 animate-fade-in">
          {filtered.map(p => (
            <ProjectCard key={p.id} p={p} basePath={basePath} clientName={clientName} serviceLabel={serviceLabel} showClient />
          ))}
        </div>
      )}

      {wizard && (
        <ProjectWizard
          clients={clients} profiles={profiles} services={services}
          templates={templates} nodes={nodes}
          fixedClientId={initialClientId}
          basePath={basePath}
          onClose={() => setWizard(false)}
        />
      )}
    </div>
  )
}

/**
 * §341 — La scheda di un progetto, una sola.
 *
 * L'elenco si legge in due modi — raggruppato per cliente o piatto — e la
 * scheda deve essere la stessa: due copie dello stesso markup divergono al
 * primo campo aggiunto, e la pagina finisce col dire due cose di sé. Sotto il
 * titolo del cliente il nome del cliente sparisce: ripeterlo su ogni riga è
 * rumore che allontana il servizio, che è l'informazione vera.
 */
function ProjectCard({ p, basePath, clientName, serviceLabel, showClient }: {
  p: { id: string; name: string; status: string; area: string; service_type: string; client_id: string | null }
  basePath: string
  clientName: (id: string) => string
  serviceLabel: (st: string) => string
  showClient: boolean
}) {
  return (
    <Link href={`${basePath}/${p.id}`}
      className="group card-interactive bg-surface border border-border rounded-2xl p-4 flex items-start gap-3 no-tap-highlight">
      <div className="w-9 h-9 rounded-xl bg-gold-dim flex items-center justify-center shrink-0">
        <FolderKanban className="w-[18px] h-[18px] text-gold-text" />
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold text-text-primary truncate flex-1">{p.name}</span>
          <span className={`text-2xs font-semibold px-2 py-0.5 rounded-full shrink-0 ${STATUS_BADGE[p.status] ?? STATUS_BADGE.draft}`}>{STATUS_LABEL[p.status] ?? p.status}</span>
        </div>
        {showClient && (
          <div className="text-2xs text-text-tertiary mt-1 truncate">
            {p.client_id ? clientName(p.client_id) : 'Progetto interno'}
          </div>
        )}
        <div className="flex items-center gap-1.5 mt-2">
          <span className={`text-2xs font-semibold capitalize ${AREA_TONE[p.area] ?? 'text-text-tertiary'}`}>{p.area}</span>
          <span className="text-2xs text-text-tertiary">·</span>
          <span className="text-2xs text-text-secondary truncate">{serviceLabel(p.service_type)}</span>
          <ChevronRight className="w-3.5 h-3.5 text-text-tertiary ml-auto opacity-0 group-hover:opacity-100 transition-opacity" />
        </div>
      </div>
    </Link>
  )
}

/**
 * §354 — il filtro area, **un comando solo in due posti**.
 *
 * Governa il calendario e l'elenco insieme: sono due modi di guardare gli
 * stessi progetti, e vederli rispondere a due filtri diversi è il motivo per
 * cui uno smette di fidarsi di quello che legge. Compare in testata al
 * calendario — dove si vede l'effetto — e nella barra dell'elenco, dove stava
 * già: stesso stato, quindi non possono divergere.
 */
/** §487 — «Le mie» o «Tutte»: stesso disegno del filtro area, accanto a lui */
function VistaPicker({ soloMie, onChange }: { soloMie: boolean; onChange: (mie: boolean) => void }) {
  return (
    <div className="flex bg-surface-active rounded-xl p-0.5 shrink-0" role="radiogroup" aria-label="Quali milestone">
      {([[true, 'Le mie'], [false, 'Tutte']] as [boolean, string][]).map(([v, label]) => (
        <button key={label} type="button" role="radio" aria-checked={soloMie === v} onClick={() => onChange(v)}
          title={v ? 'Le milestone di cui sei responsabile o in cui hai una task' : 'Le milestone di tutto il team'}
          className={`px-2.5 py-1 rounded-lg text-2xs font-semibold whitespace-nowrap transition-colors ${
            soloMie === v ? 'bg-gold text-on-gold' : 'text-text-secondary hover:text-text-primary'
          }`}>{label}</button>
      ))}
    </div>
  )
}

function AreaPicker({ value, onChange }: { value: AreaFiltro; onChange: (v: AreaFiltro) => void }) {
  return (
    <div className="flex bg-surface-active rounded-xl p-0.5 shrink-0" role="radiogroup" aria-label="Filtra per area">
      {([['', 'Tutte'], ...AREAS.map(a => [a, a] as const)] as [AreaFiltro, string][]).map(([v, label]) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} onClick={() => onChange(v)}
          className={`px-2.5 py-1 rounded-lg text-2xs font-semibold capitalize whitespace-nowrap transition-colors ${
            value === v ? 'bg-gold text-on-gold' : 'text-text-secondary hover:text-text-primary'
          }`}>{label}</button>
      ))}
    </div>
  )
}
