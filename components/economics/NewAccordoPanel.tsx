'use client'
import { useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Plus, X } from 'lucide-react'
import { addStream, activateStream, collegaProgettoAccordo } from '@/app/actions/revenue'
import { createProjectFromWizard } from '@/app/actions/create-project'
import type { CatalogService } from './ContractsPanel'

const inp = 'mt-1 w-full min-h-11 rounded-xl border border-border-interactive bg-surface px-3 text-sm text-text-primary'
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome' }).format(new Date())

/**
 * «Nuovo accordo» sta fuori dai riquadri dei lavori: un accordo può coprire più progetti, e un progetto
 * può non esistere ancora. Due date, due cose diverse: i **lavori** partono quando partono, l'**accordo**
 * parte da quando il cliente paga — possono essere in ordine qualsiasi.
 */
export function NewAccordoPanel({ clientId, clientName, projects, services, defaultKind, fixedProject }: {
  clientId: string; clientName: string; projects: { id: string; name: string; status?: string }[]; services: CatalogService[]; defaultKind: 'growth' | 'digital'
  /** dal riquadro di un lavoro: il progetto è già scelto, non si chiede e non si può creare un altro */
  fixedProject?: { id: string; name: string }
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [pending, start] = useTransition()
  const [serviceKey, setServiceKey] = useState('')
  const svc = useMemo(() => services.find(s => `${s.service_type}|${s.service_subtype ?? ''}` === serviceKey) ?? null, [services, serviceKey])
  const [label, setLabel] = useState('')
  const [kind, setKind] = useState<'growth' | 'digital'>(defaultKind)
  const [billing, setBilling] = useState<'recurring' | 'one_off'>('recurring')
  const [amount, setAmount] = useState('')
  const [start_, setStart] = useState(today())
  const [end, setEnd] = useState('')
  const [picked, setPicked] = useState<string[]>(fixedProject ? [fixedProject.id] : [])
  /* un canone si valida subito; a corpo no, perché prima servono le rate */
  const [validaScelta, setValidaScelta] = useState<boolean | null>(null)
  const [creating, setCreating] = useState(false)
  const [projName, setProjName] = useState('')
  const [projStart, setProjStart] = useState(today())
  const [shared, setShared] = useState<'incluso' | 'diviso'>('incluso')

  const pickService = (key: string) => {
    setServiceKey(key)
    const s = services.find(x => `${x.service_type}|${x.service_subtype ?? ''}` === key)
    if (s) {
      setLabel(l => l || s.label); setKind(s.area === 'digital' ? 'digital' : 'growth'); setBilling(s.price_unit === 'mese' ? 'recurring' : 'one_off')
      if (s.standard_price != null) setAmount(a => a || String(s.standard_price))
      setProjName(n => n || `${clientName} · ${s.area === 'digital' ? 'Digital' : 'Growth'} · ${s.label}`)
    }
  }
  const toggle = (id: string) => setPicked(p => p.includes(id) ? p.filter(x => x !== id) : [...p, id])
  const nAmount = Number(amount.replace(',', '.'))
  const valida = validaScelta ?? billing === 'recurring'
  const ready = label.trim().length > 0 && nAmount > 0 && !!start_ && (picked.length > 0 || (creating && projName.trim().length > 0 && !!svc))
  const reset = () => { setServiceKey(''); setLabel(''); setAmount(''); setEnd(''); setValidaScelta(null); setPicked(fixedProject ? [fixedProject.id] : []); setCreating(false); setProjName(''); setStart(today()); setProjStart(today()) }

  const submit = () => start(async () => {
    try {
      const ids = [...picked]
      if (creating) {
        if (!svc) throw new Error('Per creare il progetto scegli prima il servizio')
        const pid = await createProjectFromWizard({ project: {
          client_id: clientId, name: projName.trim(), area: svc.area, service_type: svc.service_type, service_subtype: svc.service_subtype,
          status: 'active', start_date: projStart || null }, workstreams: [] })
        ids.unshift(pid)
      }
      const stream = await addStream({
        label: label.trim(), project_id: ids[0], client_id: clientId, service_type: svc?.service_type ?? null, service_subtype: svc?.service_subtype ?? null,
        amount: nAmount, price_source: 'custom', kind, billing, start_date: start_, end_date: end || null, status: 'bozza',
      }, { projectId: ids[0], clientId })
      for (const extra of ids.slice(1)) await collegaProgettoAccordo(extra, stream.id, undefined, shared === 'incluso')
      if (fixedProject && valida) {
        await activateStream(stream.id, { projectId: ids[0], clientId })
        toast.success(billing === 'recurring' ? 'Accordo validato: da qui entra nei conti' : 'Accordo validato: aggiungi le rate perché compaiano le scadenze')
      } else toast.success('Accordo creato in bozza: completa le rate e validalo dalla scheda del lavoro')
      reset(); setOpen(false); router.refresh()
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Non riuscito') }
  })

  return (
    <div>
      <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open}
        className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-gold px-4 text-sm font-semibold text-on-gold">
        {open ? <X className="h-4 w-4" aria-hidden /> : <Plus className="h-4 w-4" aria-hidden />}{open ? 'Chiudi' : fixedProject ? 'Aggiungi accordo' : 'Nuovo accordo'}
      </button>
      {open && (
        <div className="mt-3 space-y-4 rounded-2xl border border-border bg-background/40 p-4">
          <fieldset className="grid gap-3 sm:grid-cols-2">
            <legend className="mb-1 text-2xs font-semibold text-text-secondary">Cosa si è concordato</legend>
            <label className="text-2xs text-text-secondary sm:col-span-2">Servizio a catalogo (facoltativo)
              <select value={serviceKey} onChange={e => pickService(e.target.value)} className={inp}>
                <option value="">Personalizzato</option>
                {services.map(s => <option key={`${s.service_type}|${s.service_subtype ?? ''}`} value={`${s.service_type}|${s.service_subtype ?? ''}`}>{s.label}</option>)}
              </select></label>
            <label className="text-2xs text-text-secondary sm:col-span-2">Nome dell'accordo<input value={label} onChange={e => setLabel(e.target.value)} maxLength={140} placeholder="es. Canone growth — lead generation" className={inp} /></label>
            <label className="text-2xs text-text-secondary">Tipo<select value={kind} onChange={e => setKind(e.target.value as 'growth' | 'digital')} className={inp}><option value="growth">Growth</option><option value="digital">Digital</option></select></label>
            <label className="text-2xs text-text-secondary">Fatturazione<select value={billing} onChange={e => setBilling(e.target.value as 'recurring' | 'one_off')} className={inp}><option value="recurring">Canone mensile</option><option value="one_off">A corpo</option></select></label>
            <label className="text-2xs text-text-secondary">Importo {billing === 'recurring' ? 'al mese' : 'totale'} (IVA esclusa)<input inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} placeholder="0" className={`${inp} tabular-nums`} /></label>
          </fieldset>

          <fieldset className="grid gap-3 sm:grid-cols-2">
            <legend className="mb-1 text-2xs font-semibold text-text-secondary">Da quando il cliente paga</legend>
            <label className="text-2xs text-text-secondary">Inizio accordo<input type="date" value={start_} onChange={e => setStart(e.target.value)} className={inp} /></label>
            <label className="text-2xs text-text-secondary">Fine (facoltativa)<input type="date" value={end} min={start_} onChange={e => setEnd(e.target.value)} className={inp} /></label>
            <p className="text-2xs text-text-tertiary sm:col-span-2">Non deve coincidere con l'inizio dei lavori: il progetto può partire prima e il cliente pagare da una data successiva.</p>
          </fieldset>

          {fixedProject ? (
            <p className="text-2xs text-text-secondary">Su: <strong className="text-text-primary">{fixedProject.name}</strong></p>
          ) : (
          <fieldset className="space-y-2">
            <legend className="mb-1 text-2xs font-semibold text-text-secondary">Su quali progetti</legend>
            {projects.length > 0 && <ul className="grid gap-1.5 sm:grid-cols-2">{projects.map(p => (
              <li key={p.id}><label className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-3 text-sm ${picked.includes(p.id) ? 'border-gold bg-surface-active' : 'border-border hover:bg-surface-hover'}`}>
                <input type="checkbox" checked={picked.includes(p.id)} onChange={() => toggle(p.id)} className="accent-gold" /><span className="min-w-0 flex-1 truncate">{p.name}</span></label></li>))}</ul>}
            <label className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-3 text-sm ${creating ? 'border-gold bg-surface-active' : 'border-dashed border-border hover:bg-surface-hover'}`}>
              <input type="checkbox" checked={creating} onChange={e => setCreating(e.target.checked)} className="accent-gold" />Il progetto non esiste ancora: crealo adesso
            </label>
            {creating && (
              <div className="grid gap-3 rounded-xl border border-border p-3 sm:grid-cols-2">
                {!svc && <p className="text-2xs text-warning sm:col-span-2">Scegli il servizio a catalogo qui sopra: serve per aprire il progetto.</p>}
                <label className="text-2xs text-text-secondary">Nome del progetto<input value={projName} onChange={e => setProjName(e.target.value)} maxLength={160} className={inp} /></label>
                <label className="text-2xs text-text-secondary">Inizio lavori<input type="date" value={projStart} onChange={e => setProjStart(e.target.value)} className={inp} /></label>
                <p className="text-2xs text-text-tertiary sm:col-span-2">Si crea il progetto vuoto: milestone e task le aggiungi dopo dalla scheda Progetti.</p>
              </div>)}
            {picked.length + (creating ? 1 : 0) > 1 && (
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Come si divide il prezzo">
                {([['incluso', 'Il prezzo resta sul primo, gli altri sono inclusi'], ['diviso', 'Dividi il prezzo in parti uguali']] as const).map(([k, l]) => (
                  <label key={k} className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-3 text-2xs ${shared === k ? 'border-gold bg-surface-active text-text-primary' : 'border-border text-text-secondary'}`}>
                    <input type="radio" name="div" checked={shared === k} onChange={() => setShared(k)} className="accent-gold" />{l}</label>))}
              </div>)}
          </fieldset>
          )}

          {fixedProject && (
            <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-border px-3 text-2xs text-text-secondary">
              <input type="checkbox" checked={valida} onChange={e => setValidaScelta(e.target.checked)} className="accent-gold" />
              Valida subito: da qui entra nei conti{billing === 'one_off' ? ' (a corpo: dopo aggiungi le rate)' : ''}
            </label>
          )}

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => { reset(); setOpen(false) }} className="min-h-11 rounded-xl border border-border px-4 text-sm text-text-secondary hover:bg-surface-hover">Annulla</button>
            <button type="button" disabled={!ready || pending} onClick={submit} className="min-h-11 rounded-xl bg-gold px-4 text-sm font-semibold text-on-gold disabled:opacity-40">{pending ? 'Creo…' : 'Crea accordo'}</button>
          </div>
        </div>
      )}
    </div>
  )
}
