'use client'

/**
 * §519 — la struttura di un progetto senza il livello workstream: milestone →
 * task → subtask. Nel database il progetto ha ancora la sua workstream, ma è
 * una sola e non si nomina: chi lavora vede le milestone e basta.
 */
import { useState } from 'react'
import { ChevronDown, ChevronRight, Plus, Flag } from 'lucide-react'
import type { Milestone, Task } from '@/lib/types/database'
import { STATUS_LABEL } from '@/components/tasks/task-ui'

type Persona = { id: string; full_name: string }
const MS_STATO: Record<string, string> = { da_fare: 'Da fare', in_corso: 'In corso', in_approvazione: 'In approvazione', completata: 'Completata' }

const giorni = (iso: string) => {
  const oggi = new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00').getTime()
  const d = Math.round((new Date(iso + 'T00:00:00').getTime() - oggi) / 86_400_000)
  if (d < 0) return { testo: `scaduta ${-d}g fa`, tono: 'text-error' }
  if (d === 0) return { testo: 'oggi', tono: 'text-warning' }
  if (d <= 7) return { testo: `tra ${d}g`, tono: 'text-warning' }
  return { testo: new Date(iso + 'T00:00:00').toLocaleDateString('it-IT', { day: '2-digit', month: 'short' }), tono: 'text-text-tertiary' }
}

export function StrutturaMilestone({ milestones, tasks, profiles, onOpen, onNew }: {
  milestones: Milestone[]; tasks: Task[]; profiles: Persona[]
  onOpen: (milestoneId: string) => void
  /** assente = nessun permesso di creare */
  onNew?: () => void
}) {
  const [aperte, setAperte] = useState<Record<string, boolean>>({})
  const nome = (id: string | null) => profiles.find(p => p.id === id)?.full_name ?? null
  const ordinate = [...milestones].sort((a, b) => (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999') || a.title.localeCompare(b.title, 'it'))

  if (!ordinate.length) {
    return (
      <div className="rounded-2xl border border-dashed border-border py-12 text-center">
        <Flag className="mx-auto mb-3 h-8 w-8 text-gold-text" aria-hidden />
        <p className="mb-3 text-sm text-text-secondary">Nessuna milestone. Parti dalla prima consegna del progetto.</p>
        {onNew && <button type="button" onClick={onNew} className="rounded-lg bg-gold px-4 py-2 text-2xs font-semibold text-on-gold press"><Plus className="mr-1 inline h-3.5 w-3.5" aria-hidden />Nuova milestone</button>}
      </div>
    )
  }
  return (
    <ul className="space-y-2">
      {ordinate.map(m => {
        const dentro = tasks.filter(t => t.milestone_id === m.id)
        const radici = dentro.filter(t => !t.parent_task_id)
        const fatte = dentro.filter(t => t.status === 'completato').length
        const aperta = !!aperte[m.id]
        const d = m.due_date ? giorni(m.due_date) : null
        return (
          <li key={m.id} className="rounded-2xl border border-border bg-surface">
            <div className="flex items-center gap-2 px-3 py-2.5">
              <button type="button" onClick={() => setAperte(a => ({ ...a, [m.id]: !a[m.id] }))} aria-expanded={aperta} aria-label={`${aperta ? 'Chiudi' : 'Apri'} le task di ${m.title}`}
                className="shrink-0 p-1 text-text-tertiary hover:text-text-primary">{aperta ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}</button>
              <button type="button" onClick={() => onOpen(m.id)} className="min-w-0 flex-1 text-left">
                <span className="block truncate text-sm font-bold text-text-primary">{m.title}</span>
                <span className="block truncate text-2xs text-text-tertiary">{[nome(m.owner_id), dentro.length ? `${fatte}/${dentro.length} task` : 'nessuna task'].filter(Boolean).join(' · ')}</span>
              </button>
              {d && <span className={`shrink-0 text-2xs font-semibold ${m.status === 'completata' ? 'text-text-tertiary' : d.tono}`}>{d.testo}</span>}
              <span className="shrink-0 rounded-full bg-surface-active px-2 py-0.5 text-2xs font-semibold text-text-secondary">{MS_STATO[m.status] ?? m.status}</span>
            </div>
            {aperta && (
              <ul className="space-y-1 border-t border-border px-3 py-2">
                {!radici.length && <li className="text-2xs text-text-tertiary">Nessuna task in questa milestone.</li>}
                {radici.map(t => (
                  <li key={t.id}>
                    <p className="flex items-center gap-2 text-sm"><span className="min-w-0 flex-1 truncate">{t.title}</span>
                      <span className="shrink-0 text-2xs text-text-tertiary">{nome(t.assignee_id) ?? 'non assegnata'} · {STATUS_LABEL[t.status] ?? t.status}</span></p>
                    {dentro.filter(s => s.parent_task_id === t.id).map(s => (
                      <p key={s.id} className="ml-5 flex items-center gap-2 text-2xs text-text-secondary"><span className="min-w-0 flex-1 truncate">↳ {s.title}</span><span className="shrink-0 text-text-tertiary">{STATUS_LABEL[s.status] ?? s.status}</span></p>
                    ))}
                  </li>
                ))}
              </ul>
            )}
          </li>
        )
      })}
      {onNew && <li><button type="button" onClick={onNew} className="flex w-full items-center justify-center gap-1.5 rounded-2xl border border-dashed border-border py-2.5 text-2xs font-semibold text-text-secondary hover:bg-surface-hover"><Plus className="h-3.5 w-3.5" aria-hidden />Nuova milestone</button></li>}
    </ul>
  )
}
