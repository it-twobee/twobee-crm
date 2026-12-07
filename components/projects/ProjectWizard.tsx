'use client'

import { Segmented } from '@/components/shared/formkit'
import { useState, useMemo, useEffect, useCallback, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { X, ChevronLeft, ChevronRight, Check, Loader2, Sparkles } from 'lucide-react'
import { createProjectFromWizard, attachWizardEconomics, type WizardPayload } from '@/app/actions/create-project'
import { accordiDelCliente, collegaProgettoAccordo, type AccordoDelCliente } from '@/app/actions/revenue'
import { saveWizardTemplate } from '@/app/actions/wizard'
import { apriPeriodi } from '@/app/actions/periodi'
import { formaDelProgetto } from '@/lib/workstream-presets'
import { periodiDaAprire } from '@/lib/periodi'
import { ORIZZONTE } from '@/lib/generatore-periodi'
import {
  projectName, workstreamName, bareWorkstream, bareMilestone, bareTask, type NamingCtx,
} from '@/lib/project-naming'
import type {
  ServiceCatalogEntry, ProjectTemplate, ProjectTemplateNode, ProjectArea, Priority, Visibility,
} from '@/lib/types/database'

import { StepCliente } from './wizard/StepCliente'
import { StepArea } from './wizard/StepArea'
import { StepWorkstream } from './wizard/StepWorkstream'
import { StepInfo, type InfoState } from './wizard/StepInfo'
import { StepTeam } from './wizard/StepTeam'
import { StepStruttura, applyNaming, offConventionCount, spreadDueDates } from './wizard/StepStruttura'
import { StepConferma } from './wizard/StepConferma'
import { StepEconomics, emptyEconomics, specOf, NEW_KEY, type EconomicsState } from './wizard/StepEconomics'
import {
  STEPS, nk, countTree, recOwner, applyRelativeDates,
  newTask, newMilestone, newRecurring, newWorkstream,
  type Person, type ClientOpt, type ClientChoice, type WsPick, type CorsiaScelta,
  type EventoScelto, type StepKey, FASE_DI,
  type WWorkstream, type WMilestone, type WRecurring, type WTask,
} from './wizard/types'

export function ProjectWizard({
  clients, profiles, services, templates, nodes, fixedClientId, basePath = '/progetti', onClose,
}: {
  clients: ClientOpt[]
  profiles: Person[]
  services: ServiceCatalogEntry[]
  templates: ProjectTemplate[]
  nodes: ProjectTemplateNode[]
  fixedClientId?: string
  basePath?: string
  onClose: () => void
}) {
  const router = useRouter()
  const [pending, start] = useTransition()

  /* §176: l'economics si vede solo dal portale admin — nel workspace la rotta
     non esiste nemmeno — e solo su un progetto di un cliente. La server action
     ricontrolla il ruolo: questo qui è per non mostrare quello che non serve. */
  const adminPortal = !basePath.startsWith('/workspace')

  const [eco, setEco] = useState<EconomicsState>(() => emptyEconomics(new Date().toISOString().slice(0, 7)))

  const fixed = fixedClientId ? clients.find(c => c.id === fixedClientId) : undefined
  const [step, setStep] = useState(0)
  const [client, setClient] = useState<ClientChoice | null>(
    fixed ? { kind: 'client', id: fixed.id, name: fixed.name } : null,
  )
  // l'economics ha senso solo su un cliente vero, e solo dal portale admin
  const showEco = adminPortal && client?.kind === 'client'
  /* ogni scelta porta alla domanda dopo: chi sceglie non deve cercarla scorrendo a mano */
  const vaiA = useCallback((id: string) => {
    requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  }, [])
  const [accordi, setAccordi] = useState<AccordoDelCliente[] | null>(null)
  const clientId = client?.kind === 'client' ? client.id : null
  useEffect(() => {
    setAccordi(null)
    if (!showEco || !clientId) return
    let vivo = true
    accordiDelCliente(clientId).then(list => {
      if (!vivo) return
      setAccordi(list)
      // un solo canone attivo: è quasi sempre l'accordo in cui il lavoro nuovo rientra
      const canoni = list.filter(a => a.billing === 'recurring' && a.status === 'attivo')
      if (canoni.length === 1) setEco(e => e.scelta === 'nuovo' && !e.label && !e.amount
        ? { ...e, scelta: 'esistente', streamId: canoni[0].id, customShares: false, quote: {} } : e)
    }).catch(() => vivo && setAccordi([]))
    return () => { vivo = false }
  }, [showEco, clientId])
  const steps = STEPS

  const [area, setArea] = useState<ProjectArea | ''>('')
  const [picks, setPicks] = useState<WsPick[]>([])
  const sceltaCliente = client ? (client.kind === 'client' ? client.id : 'interno') : ''
  const havePick = picks.length > 0
  useEffect(() => { if (sceltaCliente && !fixed) vaiA('wiz-area') }, [sceltaCliente, fixed, vaiA])
  useEffect(() => { if (area) vaiA('wiz-servizio') }, [area, vaiA])
  useEffect(() => { if (havePick) vaiA('wiz-partenza') }, [havePick, vaiA])
  /* §400 — le corsie scelte fra quelle del servizio, e se aprire i periodi
     appena il progetto esiste. Sono due cose diverse: le prime diventano righe
     dell'albero, i periodi no — li scrive il motore, con registro e scheletro. */
  const [corsie, setCorsie] = useState<CorsiaScelta[]>([])
  const [eventi, setEventi] = useState<EventoScelto[]>([])
  const [apriSubito, setApriSubito] = useState(true)
  const [info, setInfo] = useState<InfoState>({
    name: '', description: '', startDate: '', targetEnd: '',
    managerId: '', priority: 'media' as Priority, visibility: 'internal' as Visibility,
  })
  const [nameTouched, setNameTouched] = useState(false)
  const [team, setTeam] = useState<string[]>([])
  const [templateId, setTemplateId] = useState<string | null>(null)
  const [structure, setStructure] = useState<WWorkstream[]>([])
  const [structureTouched, setStructureTouched] = useState(false)
  const [status, setStatus] = useState<'draft' | 'active'>('draft')
  const [saveTpl, setSaveTpl] = useState({ on: false, name: '' })

  const primary = picks[0]
  const ctx: NamingCtx = useMemo(() => ({
    client: client?.kind === 'client' ? client.name : null,
    area: area || 'marketing',
    service: primary?.label ?? '',
  }), [client, area, primary])
  const suggestedName = useMemo(() => (area && primary ? projectName(ctx) : ''), [ctx, area, primary])

  // il nome segue la convention finché non lo tocchi a mano
  useEffect(() => {
    if (!nameTouched && suggestedName) setInfo(s => (s.name === suggestedName ? s : { ...s, name: suggestedName }))
  }, [suggestedName, nameTouched])

  const areaServices = useMemo(
    () => services.filter(s => s.is_active && s.area === area),
    [services, area])
  /* §400 — il ritmo del servizio principale: decide se alla creazione tocca
     anche al motore dei periodi. */
  const forma = useMemo(
    () => primary ? formaDelProgetto(services, primary) : 'none',
    [services, primary])
  const periodiDaAprirsi = useMemo(
    () => forma === 'none' ? []
      : periodiDaAprire(new Date().toISOString().slice(0, 10), forma, ORIZZONTE[forma]),
    [forma])
  const areaCounts = useMemo(() => {
    const m: Record<string, number> = {}
    services.filter(s => s.is_active).forEach(s => { m[s.area] = (m[s.area] ?? 0) + 1 })
    return m
  }, [services])

  const teamPeople = useMemo(() => {
    const ids = new Set([...team, ...(info.managerId ? [info.managerId] : [])])
    return profiles.filter(p => ids.has(p.id))
  }, [profiles, team, info.managerId])

  // ── struttura: seed dai workstream scelti oppure espansione del template ───
  /* §402 — una corsia del modello diventa una riga dell'albero **con quello che
     ha dentro**. La stessa funzione la usano il template intero (passo 6) e le
     corsie spuntate al passo 3: erano due espansioni della stessa cosa, e due
     espansioni della stessa cosa divergono al primo campo aggiunto. */
  const wsDaNodo = useCallback((w: ProjectTemplateNode): WWorkstream => {
    const byOrder = (a: ProjectTemplateNode, b: ProjectTemplateNode) => a.sort_order - b.sort_order
    const asRecurring = (n: ProjectTemplateNode): WRecurring => ({
      ...newRecurring(n.name, n.visibility, null),
      frequency: n.frequency ?? 'weekly', owner_role: n.suggested_owner_role,
      priority: n.priority ?? 'media', description: n.description,
    })
    const asTask = (n: ProjectTemplateNode): WTask => ({
      ...newTask(n.name, n.visibility),
      description: n.description, 
      priority: n.priority ?? 'media', owner_role: n.suggested_owner_role,
      rel_days: n.relative_due_days,
    })

    const children = nodes.filter(n => n.parent_id === w.id).sort(byOrder)
    const recurring: WRecurring[] = []
    const milestones: WMilestone[] = []
    for (const c of children) {
      if (c.node_type === 'recurring_task') {
        recurring.push(asRecurring(c))
      } else if (c.node_type === 'milestone') {
        const tasks = nodes.filter(n => n.parent_id === c.id && n.node_type === 'task').sort(byOrder).map(asTask)
        nodes.filter(n => n.parent_id === c.id && n.node_type === 'recurring_task').sort(byOrder)
          .forEach(r => recurring.push(asRecurring(r)))
        milestones.push({
          ...newMilestone(c.name, c.visibility, null),
          milestone_type: (c.milestone_type ?? 'delivery') as 'delivery' | 'system',
          description: c.description, owner_role: c.suggested_owner_role,
          rel_days: c.relative_due_days, tasks,
        })
      } else if (c.node_type === 'task') {
        const ms = milestones.find(m => m.title === 'Attività')
          ?? (() => { const m = newMilestone('Attività', 'internal', null); milestones.push(m); return m })()
        ms.tasks.push(asTask(c))
      }
    }
    return {
      ...newWorkstream(w.name, null),
      workstream_type: (w.workstream_type ?? 'recurring') as 'project' | 'recurring',
      visibility: w.visibility, description: w.description, milestones, recurring,
    }
  }, [nodes])

  const expandTemplate = useCallback((tid: string): WWorkstream[] => nodes
    .filter(n => n.template_id === tid && !n.parent_id && n.node_type === 'workstream')
    .sort((a, b) => a.sort_order - b.sort_order)
    .map(wsDaNodo), [nodes, wsDaNodo])

  /**
   * §404 — la struttura è **derivata**: modello intero + corsie + ricorrenze,
   * finché non la tocchi a mano. Prima il template la riscriveva di colpo
   * (`pickTemplate`) e le corsie scelte al passo 3 sparivano senza dirlo: due
   * strade che scrivevano lo stesso stato, e una cancellava l'altra.
   */
  const seed = useCallback((): WWorkstream[] => {
    const ossatura = templateId
      ? expandTemplate(templateId)
      : picks.map(p => newWorkstream(workstreamName(ctx, p.label), info.managerId || null))

    /* §402 — le corsie scelte arrivano con quello che hanno nel modello; le
       ricorrenze commerciali con le **loro** date, che vincono su quelle del
       progetto (§393): il Black Friday dura sei settimane, non un anno. */
    const aggiunte = corsie.map(c => {
      const nodo = c.nodeId ? nodes.find(n => n.id === c.nodeId) : undefined
      const base = nodo ? wsDaNodo(nodo) : newWorkstream(c.nome, null)
      return { ...base, name: workstreamName(ctx, c.nome), owner_id: info.managerId || null, workstream_type: c.tipo }
    })
    const ricorrenze = eventi.map(e => ({
      ...newWorkstream(workstreamName(ctx, e.nome), info.managerId || null),
      key: e.key,
      description: e.descrizione,
      visibility: 'client_visible' as Visibility,
      start_date: e.dal,
      end_date: e.al,
    }))
    return [...ossatura, ...aggiunte, ...ricorrenze]
  }, [templateId, expandTemplate, picks, corsie, eventi, ctx, info.managerId, nodes, wsDaNodo])

  /* Finché non tocchi la struttura resta agganciata a quello che hai scelto.
     Le date relative si applicano qui: le corsie portano tappe con un'ancora,
     e senza questo passaggio nascerebbero tutte senza scadenza. */
  useEffect(() => {
    if (!structureTouched) setStructure(applyNaming(applyRelativeDates(seed(), info.startDate), ctx))
  }, [structureTouched, seed, ctx, info.startDate])

  /* §404 — tornare al passo 3 e cambiare qualcosa **riaggancia** l'albero a
     quello che hai scelto: se restasse «toccato a mano», il modello nuovo o la
     corsia aggiunta non comparirebbero da nessuna parte, e il passo direbbe di
     aver fatto qualcosa che non è successo. La Struttura avvisa che le
     modifiche a mano si perdono, prima di perderle. */
  const scegliModello = useCallback((id: string | null) => {
    setTemplateId(id)
    setStructureTouched(false)
  }, [])
  const cambiaCorsie: React.Dispatch<React.SetStateAction<CorsiaScelta[]>> = useCallback(v => {
    setCorsie(v)
    setStructureTouched(false)
  }, [])
  const cambiaEventi: React.Dispatch<React.SetStateAction<EventoScelto[]>> = useCallback(v => {
    setEventi(v)
    setStructureTouched(false)
  }, [])
  const cambiaPicks: React.Dispatch<React.SetStateAction<WsPick[]>> = useCallback(v => {
    setPicks(v)
    setStructureTouched(false)
  }, [])

  const editStructure: React.Dispatch<React.SetStateAction<WWorkstream[]>> = useCallback(v => {
    setStructureTouched(true)
    setStructure(v)
  }, [])

  const offConvention = useMemo(() => offConventionCount(structure, ctx), [structure, ctx])
  const counts = useMemo(() => countTree(structure), [structure])
  // la modalità si legge dalla struttura: è lì che vive il tipo (una tantum / continuativo)
  const modo: 'project' | 'recurring' = structure[0]?.workstream_type ?? 'project'

  // ── navigazione ────────────────────────────────────────────────────────────
  const minStep = 0
  const valid = useCallback((s: number): boolean => {
    switch (steps[s]?.key) {
      case 'identita': return client !== null && !!area && picks.length > 0 && !!info.name.trim()
      case 'modalita': return !(info.startDate && info.targetEnd && info.targetEnd < info.startDate)
      default: return true
    }
  }, [steps, client, area, picks.length, info.name, info.startDate, info.targetEnd])
  const canNext = valid(step)
  const reachable = useCallback((s: number) => {
    for (let i = minStep; i < s; i++) if (!valid(i)) return false
    return true
  }, [minStep, valid])

  const goTo = useCallback((s: number) => {
    if (s >= minStep && s < steps.length && reachable(s)) setStep(s)
  }, [minStep, reachable, steps.length])

  /* §404 — si va a un passo **per chiave**. Con gli indici, `goTo(6)` scritto
     nella Conferma puntava alla Struttura finché la Struttura era la settima:
     al primo riordino porta altrove, e senza dire niente. */
  const goToKey = useCallback((k: StepKey) => {
    const i = steps.findIndex(x => x.key === FASE_DI[k])
    if (i >= 0) goTo(i)
  }, [steps, goTo])

  // ── quick fix richiamati dalla conferma ────────────────────────────────────
  const quickFix = useMemo(() => ({
    realignNaming: () => editStructure(s => applyNaming(s, ctx)),
    spreadDates: () => editStructure(s => spreadDueDates(s, info.startDate, info.targetEnd)),
    assignAllToPm: () => editStructure(s => s.map(w => ({
      ...w,
      // §346 — anche le ricorrenti: sono quelle che senza responsabile fanno il
      // danno peggiore, perché ne generano una nuova ogni settimana
      recurring: w.recurring.map(r => ({ ...r, owner_id: recOwner(r, w, info.managerId || null) })),
      milestones: w.milestones.map(m => ({
        ...m,
        owner_id: m.owner_id ?? (info.managerId || null),
        tasks: m.tasks.map(t => ({ ...t, assignee_id: t.assignee_id ?? (info.managerId || null) })),
      })),
    }))),
  }), [editStructure, ctx, info.startDate, info.targetEnd, info.managerId])

  // ── submit ─────────────────────────────────────────────────────────────────
  /** Data assoluta → giorni dall'avvio. Se non c'è avvio resta l'ancora del template. */
  const relDays = (due: string | null, fallback: number | null): number | null => {
    if (!due || !info.startDate) return fallback
    return Math.round(
      (new Date(due + 'T00:00:00').getTime() - new Date(info.startDate + 'T00:00:00').getTime()) / 86400000,
    )
  }

  function buildPayload(): WizardPayload {
    return {
      project: {
        client_id: client?.kind === 'client' ? client.id : null,
        name: info.name.trim(),
        description: info.description || null,
        area: area as string,
        service_type: primary?.service_type ?? 'custom',
        service_subtype: primary?.service_subtype ?? null,
        status,
        manager_id: info.managerId || null,
        priority: info.priority,
        visibility: client?.kind === 'client' ? info.visibility : 'internal',
        start_date: info.startDate || null,
        target_end_date: info.targetEnd || null,
      },
      members: team,
      workstreams: structure.map((w, i) => ({
        name: w.name,
        description: w.description,
        workstream_type: w.workstream_type,
        status: 'active',
        owner_id: w.owner_id,
        visibility: w.visibility,
        /* §393 — le date della corsia vincono su quelle del progetto: una
           ricorrenza commerciale ha le sue, e prendere quelle del progetto
           le farebbe durare un anno. */
        start_date: w.workstream_type === 'project' ? (w.start_date ?? info.startDate) || null : null,
        end_date: w.workstream_type === 'project' ? (w.end_date ?? info.targetEnd) || null : null,
        sort_order: i * 10,
        milestones: w.milestones.map((m, j) => ({
          title: m.title, description: m.description, deliverable: m.deliverable,
          milestone_type: m.milestone_type, owner_id: m.owner_id,
          due_date: m.due_date, visibility: m.visibility, sort_order: j * 10,
          tasks: m.tasks.map((t, k) => ({
            title: t.title, description: t.description, priority: t.priority,
             assignee_id: t.assignee_id, due_date: t.due_date,
            visibility: t.visibility, sort_order: k * 10,
          })),
        })),
        recurring: w.recurring.map(r => ({
          title: r.title, description: r.description, frequency: r.frequency,
          /* §346 — chi la riceve, per davvero: la riga, il workstream, il PM.
             Prima passava `r.owner_id` e basta, che dal template arriva sempre
             nullo: quindici regole nate di nessuno. */
          owner_id: recOwner(r, w, info.managerId || null),
          priority: r.priority, visibility: r.visibility, 
        })),
      })),
    }
  }

  function submit() {
    start(async () => {
      try {
        const id = await createProjectFromWizard(buildPayload())

        /* §400 — i periodi non sono righe dell'albero: li scrive il motore,
           che mette anche la riga in `project_periods` e lo scheletro dentro.
           `allaCreazione` spegne il controllo di copertura: le corsie appena
           nate hanno le date del progetto e coprirebbero il trimestre senza
           essere quel trimestre. Se fallisce resta il progetto — i periodi si
           aprono dal bottone sulla sua scheda. */
        if (apriSubito && forma !== 'none') {
          try {
            const e = await apriPeriodi(id, { allaCreazione: true })
            if (e.creati.length) toast.success(`${e.riepilogo}: ${e.creati.map(x => x.etichetta).join(', ')}`)
          } catch (e) {
            toast.error(`Progetto creato, i periodi no: ${e instanceof Error ? e.message : 'errore'}`)
          }
        }

        /* L'accordo economico è una scrittura a parte: se fallisce resta il
           progetto, e la quotazione si rifà dalla sua scheda. Meglio un
           progetto senza numeri che nessun progetto. */
        if (showEco && eco.scelta === 'esistente' && eco.streamId) {
          try {
            const custom = eco.customShares || (accordi?.find(a => a.id === eco.streamId)?.projects.some(p => p.percent !== null) ?? false)
            await collegaProgettoAccordo(id, eco.streamId, custom
              ? Object.entries(eco.quote).map(([k, v]) => ({ project_id: k === NEW_KEY ? id : k, percent: Number(v.replace(',', '.')) }))
              : undefined)
          } catch (e) {
            toast.error(`Progetto creato, ma il collegamento all'accordo no: ${e instanceof Error ? e.message : 'errore'}`)
          }
        }
        if (showEco && eco.scelta === 'nuovo' && eco.enabled && eco.label.trim() && Number(eco.amount.replace(',', '.')) > 0) {
          try {
            await attachWizardEconomics(id, {
              label: eco.label.trim(),
              billing: eco.billing,
              amount: Number(eco.amount.replace(',', '.')),
              status: eco.status,
              payment_terms: eco.payment_terms.trim() || null,
              schedule: specOf(eco),
              subcontract: eco.subOn && Number(eco.subAmount.replace(',', '.')) > 0 ? {
                label: eco.subLabel.trim() || 'Subappalto',
                supplier: eco.subSupplier.trim() || null,
                amount: Number(eco.subAmount.replace(',', '.')),
                mirror: eco.subMirror,
              } : null,
            })
          } catch (e) {
            toast.error(`Progetto creato, ma l'economics no: ${e instanceof Error ? e.message : 'errore'}`)
          }
        }
        if (saveTpl.on && saveTpl.name.trim() && structure.length) {
          // il template va salvato "nudo": niente prefissi di cliente o servizio
          try {
            await saveWizardTemplate({
              name: saveTpl.name, service_type: primary?.service_type ?? 'custom',
              service_subtype: primary?.service_subtype ?? null,
              // le date assolute tornano relative all'avvio: un template con
              // dentro il 12 marzo non è riutilizzabile, «+14 giorni» sì
              workstreams: structure.map(w => ({
                name: bareWorkstream(w.name, ctx) || w.name,
                description: w.description,
                workstream_type: w.workstream_type, visibility: w.visibility,
                recurring: w.recurring.map(r => ({
                  name: r.title, description: r.description, frequency: r.frequency, priority: r.priority,
                  visibility: r.visibility, 
                  suggested_owner_role: r.owner_role,
                })),
                milestones: w.milestones.map(m => ({
                  name: bareMilestone(m.title), description: m.description,
                  milestone_type: m.milestone_type, visibility: m.visibility,
                  suggested_owner_role: m.owner_role,
                  relative_due_days: relDays(m.due_date, m.rel_days),
                  tasks: m.tasks.map(t => ({
                    name: bareTask(t.title), description: t.description, visibility: t.visibility,
                    priority: t.priority, 
                    suggested_owner_role: t.owner_role,
                    relative_due_days: relDays(t.due_date, t.rel_days),
                  })),
                })),
              })),
            })
            toast.success('Template salvato')
          } catch (e) {
            toast.error(`Progetto creato, template no: ${e instanceof Error ? e.message : 'errore'}`)
          }
        }
        toast.success('Progetto creato', { action: { label: 'Apri', onClick: () => router.push(`${basePath}/${id}`) } })
        router.push(`${basePath}/${id}`)
        router.refresh()
        onClose()
      } catch (e) { toast.error(e instanceof Error ? e.message : 'Errore') }
    })
  }

  const last = step === steps.length - 1
  const advance = useCallback(() => { if (canNext && !last) setStep(s => s + 1) }, [canNext, last])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { onClose(); return }
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); advance() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, advance])

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-scrim sm:p-4 animate-fade-in" onClick={onClose}>
      <div onClick={e => e.stopPropagation()} role="dialog" aria-label="Nuovo progetto"
        className="bg-surface border border-border rounded-t-2xl sm:rounded-2xl w-full max-w-4xl h-[94vh] sm:h-[86vh] flex flex-col shadow-pop animate-slide-up pb-safe overflow-hidden">

        <div className="flex items-center justify-between px-4 py-3 border-b border-border shrink-0">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-text-primary font-heading">Nuovo progetto</h2>
            <p className="text-2xs text-text-tertiary truncate">
              {info.name || suggestedName || 'Compila i passaggi, il nome si costruisce da solo'}
            </p>
          </div>
          <button onClick={onClose} aria-label="Chiudi" className="text-text-tertiary hover:text-text-primary shrink-0">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 flex min-h-0">
          {/* rail verticale */}
          <nav aria-label="Passaggi" className="hidden md:flex flex-col gap-0.5 w-52 shrink-0 border-r border-border p-2 overflow-y-auto">
            {steps.map((s, i) => {
              const done = i < step && valid(i)
              const on = i === step
              const can = reachable(i) && i >= minStep
              return (
                <button key={s.key} type="button" onClick={() => goTo(i)} disabled={!can} aria-current={on ? 'step' : undefined}
                  className={`flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-left transition-colors ${
                    on ? 'bg-gold-dim' : can ? 'hover:bg-surface-hover' : 'opacity-40 cursor-not-allowed'
                  }`}>
                  <span className={`w-6 h-6 rounded-lg flex items-center justify-center text-2xs font-bold shrink-0 ${
                    on ? 'bg-gold text-on-gold' : done ? 'bg-success-dim text-success' : 'bg-surface-active text-text-tertiary'
                  }`}>
                    {done ? <Check className="w-3.5 h-3.5" strokeWidth={3} /> : i + 1}
                  </span>
                  <span className="min-w-0">
                    <span className={`block text-2xs font-semibold truncate ${on ? 'text-text-primary' : 'text-text-secondary'}`}>{s.label}</span>
                    <span className="block text-2xs text-text-tertiary truncate">{s.hint}</span>
                  </span>
                </button>
              )
            })}
          </nav>

          {/* progress compatto su mobile */}
          <div className="flex-1 flex flex-col min-w-0">
            <div className="md:hidden px-4 py-2 border-b border-border shrink-0">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-2xs font-semibold text-text-primary">{step + 1}. {steps[step].label}</span>
                <span className="text-2xs text-text-tertiary tabular">{step + 1}/{steps.length}</span>
              </div>
              <div className="h-1 rounded-full bg-surface-active overflow-hidden">
                <div className="h-full bg-gold transition-all" style={{ width: `${((step + 1) / steps.length) * 100}%` }} />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-5 min-h-0">
              {steps[step].key === 'identita' && (
                <div className="space-y-6">
                  {!fixed && <StepCliente clients={clients} value={client} onChange={setClient} />}
                  {client && <StepArea value={area} onChange={a => {
                    setArea(a); setPicks([]); setCorsie([]); setEventi([]); setTemplateId(null); setStructureTouched(false)
                  }} counts={areaCounts} />}
                  {client && area && (
                    <StepWorkstream area={area} services={areaServices} templates={templates} nodes={nodes}
                      picks={picks} setPicks={cambiaPicks}
                      templateId={templateId} setTemplateId={scegliModello}
                      corsie={corsie} setCorsie={cambiaCorsie} eventi={eventi} setEventi={cambiaEventi}
                      periodi={periodiDaAprirsi} apriPeriodi={apriSubito} setApriPeriodi={setApriSubito}
                      strutturaToccata={structureTouched} canPersist />
                  )}
                  {client && area && picks.length > 0 && (
                    <StepInfo parte="identita" state={info} suggestedName={suggestedName} profiles={profiles}
                      hasClient={client?.kind === 'client'}
                      patch={p => { if (p.name !== undefined) setNameTouched(true); setInfo(s => ({ ...s, ...p })) }} />
                  )}
                </div>
              )}
              {steps[step].key === 'modalita' && (
                <div className="space-y-5">
                  <div>
                    <h3 className="text-sm font-bold text-text-primary font-heading">Una tantum o continuativo?</h3>
                    <p className="mb-2 text-2xs text-text-tertiary">Un lavoro con una fine, o un servizio che prosegue nel tempo. La fatturazione si decide a parte, nell&apos;accordo.</p>
                    <Segmented ariaLabel="Modalità del progetto" value={modo}
                      onChange={v => editStructure(s => s.map(w => ({ ...w, workstream_type: v })))}
                      options={[{ value: 'project', label: 'Una tantum' }, { value: 'recurring', label: 'Continuativo' }]} />
                  </div>
                  <StepInfo parte="modalita" state={info} suggestedName={suggestedName} profiles={profiles}
                    hasClient={client?.kind === 'client'}
                    patch={p => setInfo(s => ({ ...s, ...p }))} />
                </div>
              )}
              {steps[step].key === 'piano' && (
                <div className="space-y-6">
                  <StepTeam profiles={profiles} team={team} setTeam={setTeam}
                    managerId={info.managerId} canInvite />
                  <StepStruttura structure={structure} setStructure={editStructure} team={teamPeople}
                    ctx={ctx} area={area || 'marketing'} services={areaServices}
                    startDate={info.startDate} targetEnd={info.targetEnd}
                    managerId={info.managerId || null}
                    modello={templates.find(t => t.id === templateId)?.name ?? null}
                    onCambiaModello={() => goToKey('workstream')} />
                </div>
              )}
              {steps[step].key === 'riepilogo' && client && (
                <div className="space-y-5">
                  <StepConferma
                    client={client} area={area} serviceLabel={picks.map(p => p.label).join(' · ')}
                    name={info.name} description={info.description}
                    startDate={info.startDate} targetEnd={info.targetEnd}
                    managerId={info.managerId} priority={info.priority} visibility={info.visibility}
                    team={team} profiles={profiles} structure={structure} offConvention={offConvention}
                    periodi={apriSubito ? periodiDaAprirsi.map(p => p.etichetta) : []}
                    modello={templates.find(t => t.id === templateId)?.name ?? null}
                    status={status} setStatus={setStatus} saveTpl={saveTpl} setSaveTpl={setSaveTpl}
                    goTo={goToKey} quickFix={quickFix} />
                  {showEco && client.kind === 'client' && (
                    <details className="rounded-2xl border border-border bg-background/40 p-3">
                      <summary className="cursor-pointer text-sm font-semibold text-text-primary">Accordo economico <span className="text-2xs font-normal text-text-tertiary">· facoltativo, si può compilare anche dopo</span></summary>
                      <div className="mt-3"><StepEconomics value={eco} onChange={setEco} clientName={client.name} accordi={accordi} projectName={info.name} /></div>
                    </details>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3 px-4 py-3 border-t border-border shrink-0">
          <button onClick={() => setStep(s => Math.max(minStep, s - 1))} disabled={step === minStep}
            className="flex items-center gap-1 text-sm text-text-secondary disabled:opacity-30 hover:text-text-primary press">
            <ChevronLeft className="w-4 h-4" />Indietro
          </button>

          <span className="ml-auto hidden sm:flex items-center gap-2 text-2xs text-text-tertiary">
            {steps[step].key === 'piano' && counts.ws > 0 && (
              <span className="flex items-center gap-1"><Sparkles className="w-3 h-3" />{counts.ms} milestone · {counts.tk} task</span>
            )}
            <kbd className="px-1.5 py-0.5 rounded bg-surface-active font-sans">⌘⏎</kbd> avanti
          </span>

          {!last ? (
            <button onClick={advance} disabled={!canNext}
              className="flex items-center gap-1 text-sm font-semibold bg-gold text-on-gold px-4 py-2 rounded-xl disabled:opacity-40 press">
              Avanti<ChevronRight className="w-4 h-4" />
            </button>
          ) : (
            <button onClick={submit} disabled={pending || !info.name.trim() || !client}
              className="flex items-center gap-1.5 text-sm font-semibold bg-gold text-on-gold px-4 py-2 rounded-xl disabled:opacity-40 press">
              {pending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
              {pending ? 'Creo…' : status === 'active' ? 'Crea e attiva' : 'Crea bozza'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
