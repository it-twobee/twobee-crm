import Link from 'next/link'
import { ArrowLeft, Briefcase, ListTodo } from 'lucide-react'

/** §512 — la barra dello spazio «lavori» dentro Social: progetti, task, ritorno */
export function BarraSocial({ base, attiva }: { base: string; attiva: 'progetti' | 'task' }) {
  const voce = (on: boolean) => `flex min-h-10 shrink-0 items-center gap-2 rounded-xl px-3 text-sm font-semibold ${on ? 'bg-gold text-on-gold' : 'text-text-secondary hover:bg-surface-hover hover:text-text-primary'}`
  return (
    <nav aria-label="Lavori di Social" className="sticky top-0 z-20 flex gap-1 overflow-x-auto border-b border-border bg-background px-3 py-2 sm:px-6">
      <Link href={`${base}/social`} className={voce(false)}><ArrowLeft className="h-4 w-4" aria-hidden />Social</Link>
      <Link href={`${base}/social/progetti`} aria-current={attiva === 'progetti' ? 'page' : undefined} className={voce(attiva === 'progetti')}><Briefcase className="h-4 w-4" aria-hidden />Progetti social</Link>
      <Link href={`${base}/social/task`} aria-current={attiva === 'task' ? 'page' : undefined} className={voce(attiva === 'task')}><ListTodo className="h-4 w-4" aria-hidden />Task social</Link>
    </nav>
  )
}
