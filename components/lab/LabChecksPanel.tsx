import type { Check } from '@/lib/lab-resources-audit'

/* §563 — i riscontri dei dati: ogni numero della sezione contro il documento o la fonte che lo spiega. */
const TONE = { ok: 'bg-success-dim text-success', warn: 'bg-warning-dim text-warning', ko: 'bg-error-dim text-error' } as const
const WORD = { ok: 'Torna', warn: 'Da vedere', ko: 'Non torna' } as const

export default function LabChecksPanel({ checks, title = 'Riscontri dei dati', open }: { checks: Check[]; title?: string; open?: boolean }) {
  const ko = checks.filter(c => c.status === 'ko').length, warn = checks.filter(c => c.status === 'warn').length
  return <details open={open ?? (ko > 0)} className="rounded-2xl border border-border bg-surface p-4">
    <summary className="flex cursor-pointer flex-wrap items-center gap-2 py-1 text-sm font-semibold text-text-primary">{title}
      <span className={`rounded-full px-2 py-0.5 text-2xs font-semibold ${ko ? TONE.ko : warn ? TONE.warn : TONE.ok}`}>{ko ? `${ko} non tornano` : warn ? `${warn} da vedere` : 'tutto torna'}</span>
      <span className="text-2xs font-normal text-text-secondary">{checks.length} controlli</span></summary>
    <ul className="mt-3 space-y-2">{checks.map(c => <li key={c.id} className="rounded-xl bg-surface-hover p-3">
      <div className="flex flex-wrap items-start gap-2"><span className={`mt-0.5 shrink-0 rounded-full px-2 py-0.5 text-2xs font-semibold ${TONE[c.status]}`}>{WORD[c.status]}</span><div className="min-w-0 flex-1"><p className="text-sm text-text-primary">{c.title}</p><p className="text-2xs text-text-secondary">{c.detail}</p></div></div>
      {c.items.length > 0 && <ul className="mt-2 space-y-1 pl-2 text-2xs text-text-secondary">{c.items.slice(0, 15).map(i => <li key={i}>· {i}</li>)}{c.items.length > 15 && <li>… e altre {c.items.length - 15}</li>}</ul>}
    </li>)}</ul>
    <p className="mt-3 text-2xs text-text-tertiary">«Non torna» = due fonti dicono cose diverse (con lo scarto). «Da vedere» = manca una fonte: il dato resta n/d, non è un errore. Nessun valore viene corretto da qui.</p>
  </details>
}
