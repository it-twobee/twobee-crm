'use client'

/**
 * §583 — la vista Progetti di OS, **filtrata sui soli progetti social**: il calendario delle milestone
 * (una corsia per progetto) e, sotto, una scheda per progetto con l'avanzamento. Sola lettura: struttura
 * e milestone si governano dalla pagina del progetto, che l'account «solo Social» non ha. I dati sono
 * quelli già tagliati dal server sul perimetro di chi guarda (`caricaLavori`).
 */
import { useMemo, useState } from 'react'
import { Search } from 'lucide-react'
import { ProjectGantt, type GanttLane } from '@/components/projects/ProjectGantt'
import type { Milestone } from '@/lib/types/database'
import type { DatiSocial } from '@/lib/social-ped-types'
import { giornoBreve } from '@/lib/social-ped'
import { Chip, Pannello, Titolo, Vuoto, campo } from './parti'

const ACCENTI = ['bg-gold', 'bg-info', 'bg-accent', 'bg-success', 'bg-orange', 'bg-warning']
const STATO_TASK_CHIUSO = 'completato'

export function ProgettiSocial({ dati }: { dati: DatiSocial }) {
  const l = dati.lavori
  const [q, setQ] = useState('')
  const [cliente, setCliente] = useState('')
  const cerca = q.trim().toLowerCase()
  const progetti = useMemo(() => l.progetti
    .filter(p => (!cliente || p.client_id === cliente) && (!cerca || `${p.cliente} ${p.nome}`.toLowerCase().includes(cerca)))
    .sort((a, b) => a.cliente.localeCompare(b.cliente, 'it') || a.nome.localeCompare(b.nome, 'it')), [l.progetti, cliente, cerca])
  const clienti = useMemo(() => Array.from(new Map(l.progetti.map(p => [p.client_id, p.cliente])).entries()).sort((a, b) => a[1].localeCompare(b[1], 'it')), [l.progetti])

  const lanes: GanttLane[] = useMemo(() => progetti.map((p, i) => ({
    id: p.id, name: p.nome, subtitle: p.cliente, accent: ACCENTI[i % ACCENTI.length], depth: 0,
    milestones: l.milestone.filter(m => m.project_id === p.id && m.milestone_type !== 'system').map(m => ({ milestone_type: 'delivery', ...m, workstream_id: p.id }) as unknown as Milestone),
    emptyLabel: 'nessuna milestone datata',
  })), [progetti, l.milestone])

  const scheda = (id: string) => {
    // «Operatività continua» è il contenitore delle task senza milestone: non è un traguardo
    const ms = l.milestone.filter(m => m.project_id === id && m.milestone_type !== 'system')
    const fatte = ms.filter(m => m.status === 'completata').length
    const prossima = ms.filter(m => m.status !== 'completata' && m.due_date).sort((a, b) => a.due_date!.localeCompare(b.due_date!))[0]
    const task = l.task.filter(t => t.project_id === id)
    const aperte = task.filter(t => t.status !== STATO_TASK_CHIUSO)
    const ritardo = aperte.filter(t => !!t.due_date && t.due_date < dati.oggi).length
    return { ms, fatte, prossima, aperte: aperte.length, ritardo }
  }

  return (
    <div className="space-y-4">
      <Titolo occhiello="Solo social" titolo="Progetti" spiega="I progetti social dei tuoi clienti: il calendario delle milestone e lo stato di ognuno." />
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-48 flex-1 sm:max-w-sm">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-tertiary" aria-hidden />
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Cerca progetto o cliente" aria-label="Cerca" className={`${campo} pl-9`} />
        </label>
        <select value={cliente} onChange={e => setCliente(e.target.value)} aria-label="Cliente" className={`${campo} !w-auto`}>
          <option value="">Tutti i clienti</option>{clienti.map(([id, nome]) => <option key={id} value={id}>{nome}</option>)}
        </select>
      </div>
      {!progetti.length ? <Pannello><Vuoto>{l.progetti.length ? 'Nessun progetto con questi filtri.' : 'Non hai progetti social attivi.'}</Vuoto></Pannello> : (
        <>
          <ProjectGantt title="Calendario milestone · per progetto" lanes={lanes} labelWidth={260}
            headerNote={<>· {progetti.length} progetti · {lanes.reduce((n, x) => n + x.milestones.length, 0)} milestone</>}
            emptyHint="Nessuna milestone datata sui progetti social." />
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {progetti.map(p => {
              const s = scheda(p.id)
              return (
                <article key={p.id} className="space-y-2 rounded-2xl border border-border bg-surface p-4">
                  <div><p className="text-2xs font-semibold text-text-secondary">{p.cliente}</p><h3 className="break-words font-heading text-base font-bold text-text-primary">{p.nome}</h3></div>
                  <div className="flex flex-wrap gap-1.5">
                    <Chip>{s.fatte}/{s.ms.length} milestone</Chip>
                    <Chip>{s.aperte} task aperte</Chip>
                    {s.ritardo > 0 && <span className="rounded-full bg-error-dim px-2 py-0.5 text-2xs font-semibold text-error">{s.ritardo} in ritardo</span>}
                  </div>
                  <p className="text-xs text-text-secondary">{s.prossima ? `Prossima: ${s.prossima.title} · ${giornoBreve(s.prossima.due_date!)}` : s.ms.length ? 'Nessuna milestone aperta con una data' : 'Nessuna milestone'}</p>
                </article>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}
