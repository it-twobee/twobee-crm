'use client'

import { useMemo, useState, useTransition } from 'react'
import { toast } from 'sonner'
import { Receipt, Download, Upload, Loader2, X, Trash2, Lock, Search, ChevronDown, ChevronRight, Archive } from 'lucide-react'
import { getPayslipUrl, uploadPayslip, deletePayslip } from '@/app/actions/payslips'
import type { Payslip } from '@/lib/types/database'
import { VoceSezione } from '@/components/workspace/VoceSezione'

const MONTHS = ['Gennaio','Febbraio','Marzo','Aprile','Maggio','Giugno','Luglio','Agosto','Settembre','Ottobre','Novembre','Dicembre']

export function PayslipsClient({ payslips, isAdmin, currentUserId, team }: {
  payslips: Payslip[]
  isAdmin: boolean
  currentUserId: string
  team: { id: string; full_name: string }[]
}) {
  const [showUpload, setShowUpload] = useState(false)
  const [downloading, setDownloading] = useState<string | null>(null)

  const download = async (p: Payslip) => {
    setDownloading(p.id)
    const res = await getPayslipUrl(p.id)
    setDownloading(null)
    if ('error' in res) { toast.error(res.error); return }
    // Il link è firmato e scade in 60s: apriamolo subito, non conserviamolo.
    window.open(res.url, '_blank', 'noopener,noreferrer')
  }

  if (isAdmin) {
    return (
      <div className="p-6 space-y-5">
        <header className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-text-primary flex items-center gap-2">
              <Receipt className="w-5 h-5 text-gold-text" aria-hidden="true" />Buste Paga
            </h1>
            <p className="text-text-tertiary text-sm mt-0.5 flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5" aria-hidden="true" />Vedi e gestisci le buste paga del team
            </p>
            <VoceSezione sezione="buste_paga" className="text-2xs text-text-tertiary mt-1" />
          </div>
          <button onClick={() => setShowUpload(true)}
            className="flex items-center gap-2 px-4 py-2 bg-gold text-on-gold text-sm font-semibold rounded-xl hover:bg-gold/90 transition-colors shrink-0">
            <Upload className="w-4 h-4" aria-hidden="true" />Carica
          </button>
        </header>
        <PayslipsAdmin payslips={payslips} team={team} download={download} downloading={downloading} />
        {showUpload && <UploadModal team={team} onClose={() => setShowUpload(false)} />}
      </div>
    )
  }

  const byYear = new Map<number, Payslip[]>()
  for (const p of payslips) {
    if (!byYear.has(p.year)) byYear.set(p.year, [])
    byYear.get(p.year)!.push(p)
  }
  const years = Array.from(byYear.keys()).sort((a, b) => b - a)

  return (
    <div className="p-6 space-y-6">
      <header className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-text-primary flex items-center gap-2">
            <Receipt className="w-5 h-5 text-gold-text" aria-hidden="true" />
            Buste Paga
          </h1>
          <p className="text-text-tertiary text-sm mt-0.5 flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5" aria-hidden="true" />
            {isAdmin ? 'Vedi e gestisci le buste paga del team' : 'Solo tu puoi vedere le tue buste paga'}
          </p>
          <VoceSezione sezione="buste_paga" className="text-2xs text-text-tertiary mt-1" />
        </div>
        {isAdmin && (
          <button
            onClick={() => setShowUpload(true)}
            className="flex items-center gap-2 px-4 py-2 bg-gold text-on-gold text-sm font-semibold rounded-xl hover:bg-gold/90 transition-colors shrink-0"
          >
            <Upload className="w-4 h-4" aria-hidden="true" />
            Carica
          </button>
        )}
      </header>

      {payslips.length === 0 && (
        <div className="text-center py-20 text-text-tertiary text-sm">
          Nessuna busta paga disponibile.
        </div>
      )}

      {years.map(year => (
        <section key={year} className="space-y-2">
          <div className="flex items-center gap-3">
            <h2 className="text-sm font-bold text-text-secondary tabular">{year}</h2>
            <div className="flex-1 h-px bg-border" />
            <span className="text-xs text-text-tertiary tabular">{byYear.get(year)!.length}</span>
          </div>

          <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {byYear.get(year)!.map(p => (
              <li key={p.id}
                className="flex items-center gap-3 rounded-xl border border-border bg-surface px-4 py-3">
                <Receipt className="w-4 h-4 text-text-tertiary shrink-0" aria-hidden="true" />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-text-primary truncate">{MONTHS[p.month - 1]}</p>
                  {isAdmin && p.profile_id !== currentUserId && (
                    <p className="text-2xs text-text-tertiary truncate">
                      {team.find(t => t.id === p.profile_id)?.full_name ?? 'Sconosciuto'}
                    </p>
                  )}
                </div>
                <button
                  onClick={() => download(p)}
                  disabled={downloading === p.id}
                  aria-label={`Scarica busta paga di ${MONTHS[p.month - 1]} ${year}`}
                  className="p-2 rounded-lg text-text-tertiary hover:text-gold-text hover:bg-surface-hover transition-colors disabled:opacity-50"
                >
                  {downloading === p.id
                    ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    : <Download className="w-4 h-4" aria-hidden="true" />}
                </button>
                {isAdmin && <DeleteButton payslipId={p.id} />}
              </li>
            ))}
          </ul>
        </section>
      ))}

      {showUpload && isAdmin && (
        <UploadModal team={team} onClose={() => setShowUpload(false)} />
      )}
    </div>
  )
}

function DeleteButton({ payslipId }: { payslipId: string }) {
  const [pending, start] = useTransition()
  const [confirming, setConfirming] = useState(false)

  if (!confirming) {
    return (
      <button
        onClick={() => setConfirming(true)}
        aria-label="Elimina busta paga"
        className="p-2 rounded-lg text-text-tertiary hover:text-error hover:bg-error-dim transition-colors"
      >
        <Trash2 className="w-4 h-4" aria-hidden="true" />
      </button>
    )
  }

  return (
    <div className="flex items-center gap-1">
      <button
        onClick={() => start(async () => {
          const res = await deletePayslip(payslipId)
          if ('error' in res) toast.error(res.error)
          else toast.success('Busta paga eliminata')
        })}
        disabled={pending}
        className="px-2 py-1 rounded-lg bg-error text-xs font-semibold text-on-error disabled:opacity-50"
      >
        {pending ? '…' : 'Conferma'}
      </button>
      <button onClick={() => setConfirming(false)} aria-label="Annulla"
        className="p-1 text-text-tertiary hover:text-text-primary">
        <X className="w-3.5 h-3.5" aria-hidden="true" />
      </button>
    </div>
  )
}

function UploadModal({ team, onClose }: { team: { id: string; full_name: string }[]; onClose: () => void }) {
  const [pending, start] = useTransition()
  const now = new Date()

  return (
    <div className="fixed inset-0 bg-scrim backdrop-blur-sm z-50 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-surface border border-border rounded-2xl w-full max-w-md shadow-2xl" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-border">
          <h2 className="text-sm font-bold text-text-primary">Carica busta paga</h2>
          <button onClick={onClose} aria-label="Chiudi" className="text-text-tertiary hover:text-text-primary">
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <form
          action={(fd: FormData) => start(async () => {
            const res = await uploadPayslip(fd)
            if ('error' in res) toast.error(res.error)
            else { toast.success('Busta paga caricata'); onClose() }
          })}
          className="p-5 space-y-4"
        >
          <div>
            <label htmlFor="profile_id" className="text-text-tertiary text-xs mb-1.5 block">Dipendente</label>
            <select id="profile_id" name="profile_id" required
              className="w-full bg-background border border-border-interactive rounded-xl px-3 py-2 text-sm text-text-primary">
              <option value="">Seleziona…</option>
              {team.map(t => <option key={t.id} value={t.id}>{t.full_name}</option>)}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="month" className="text-text-tertiary text-xs mb-1.5 block">Mese</label>
              <select id="month" name="month" defaultValue={now.getMonth() + 1} required
                className="w-full bg-background border border-border-interactive rounded-xl px-3 py-2 text-sm text-text-primary">
                {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="year" className="text-text-tertiary text-xs mb-1.5 block">Anno</label>
              <input id="year" name="year" type="number" defaultValue={now.getFullYear()} min={2000} max={2100} required
                className="w-full bg-background border border-border-interactive rounded-xl px-3 py-2 text-sm text-text-primary tabular" />
            </div>
          </div>

          <div>
            <label htmlFor="file" className="text-text-tertiary text-xs mb-1.5 block">File (PDF)</label>
            <input id="file" name="file" type="file" accept="application/pdf,image/*" required
              className="w-full text-sm text-text-secondary file:mr-3 file:px-3 file:py-1.5 file:rounded-lg file:border-0 file:bg-surface-active file:text-text-primary file:text-xs" />
          </div>

          <div className="flex gap-2 pt-1">
            <button type="submit" disabled={pending}
              className="flex-1 py-2.5 bg-gold text-on-gold text-sm font-semibold rounded-xl hover:bg-gold/90 disabled:opacity-40 transition-colors">
              {pending ? <Loader2 className="w-4 h-4 animate-spin mx-auto" aria-hidden="true" /> : 'Carica'}
            </button>
            <button type="button" onClick={onClose}
              className="px-4 py-2.5 text-text-tertiary text-sm rounded-xl hover:text-text-primary transition-colors">
              Annulla
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

/* §520 — le buste per **persona**, poi per anno: cerca, filtra, ordina, e scegli
   una, alcune o tutte per scaricarle in un ZIP (una cartella a testa). */
function PayslipsAdmin({ payslips, team, download, downloading }: {
  payslips: Payslip[]; team: { id: string; full_name: string }[]
  download: (p: Payslip) => void; downloading: string | null
}) {
  const [q, setQ] = useState('')
  const [anno, setAnno] = useState('')
  const [mese, setMese] = useState('')
  const [ordine, setOrdine] = useState<'nome' | 'recenti'>('nome')
  const [aperti, setAperti] = useState<Set<string>>(new Set())
  const [scelte, setScelte] = useState<Set<string>>(new Set())
  const [scarico, setScarico] = useState(false)
  const nome = (id: string) => team.find(t => t.id === id)?.full_name ?? 'Sconosciuto'
  const anni = useMemo(() => Array.from(new Set(payslips.map(p => p.year))).sort((a, b) => b - a), [payslips])

  const gruppi = useMemo(() => {
    const t = q.trim().toLowerCase()
    const per = new Map<string, Payslip[]>()
    for (const p of payslips) {
      if (anno && String(p.year) !== anno) continue
      if (mese && String(p.month) !== mese) continue
      if (t && !nome(p.profile_id).toLowerCase().includes(t)) continue
      const l = per.get(p.profile_id) ?? []; l.push(p); per.set(p.profile_id, l)
    }
    const out = Array.from(per.entries()).map(([id, list]) => ({
      id, nome: nome(id), list: list.sort((a, b) => b.year - a.year || b.month - a.month),
    }))
    return out.sort((a, b) => ordine === 'nome'
      ? a.nome.localeCompare(b.nome, 'it')
      : (b.list[0].year * 100 + b.list[0].month) - (a.list[0].year * 100 + a.list[0].month) || a.nome.localeCompare(b.nome, 'it'))
  }, [payslips, team, q, anno, mese, ordine]) // eslint-disable-line react-hooks/exhaustive-deps

  const visibili = gruppi.flatMap(g => g.list.map(p => p.id))
  const tutte = visibili.length > 0 && visibili.every(id => scelte.has(id))
  const alterna = (ids: string[], on: boolean) => setScelte(prev => { const n = new Set(prev); ids.forEach(id => on ? n.add(id) : n.delete(id)); return n })
  const apriChiudi = (id: string) => setAperti(p => { const n = new Set(p); n.has(id) ? n.delete(id) : n.add(id); return n })
  const filtrando = !!(q.trim() || anno || mese)

  const scaricaZip = async (ids: string[]) => {
    setScarico(true)
    try {
      const r = await fetch('/api/payslips/export', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids }) })
      if (!r.ok) { toast.error((await r.json().catch(() => null))?.error ?? 'Download non riuscito'); return }
      const url = URL.createObjectURL(await r.blob())
      const a = Object.assign(document.createElement('a'), { href: url, download: 'buste-paga.zip' })
      a.click(); setTimeout(() => URL.revokeObjectURL(url), 1500)
    } finally { setScarico(false) }
  }
  const campo = 'rounded-xl border border-border-interactive bg-background px-3 py-2 text-sm text-text-primary'

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[14rem] flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-secondary" aria-hidden="true" />
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Cerca una persona…" aria-label="Cerca una persona" className={`${campo} w-full pl-9`} />
        </div>
        <select value={anno} onChange={e => setAnno(e.target.value)} aria-label="Anno" className={campo}>
          <option value="">Tutti gli anni</option>{anni.map(a => <option key={a} value={a}>{a}</option>)}
        </select>
        <select value={mese} onChange={e => setMese(e.target.value)} aria-label="Mese" className={campo}>
          <option value="">Tutti i mesi</option>{MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
        </select>
        <select value={ordine} onChange={e => setOrdine(e.target.value as 'nome' | 'recenti')} aria-label="Ordina" className={campo}>
          <option value="nome">Per nome</option><option value="recenti">Più recenti</option>
        </select>
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-xl bg-surface-active px-3 py-2 text-sm">
        <label className="flex cursor-pointer items-center gap-2 font-semibold text-text-primary">
          <input type="checkbox" checked={tutte} onChange={e => alterna(visibili, e.target.checked)} className="accent-gold" disabled={!visibili.length} />
          Seleziona {filtrando ? 'tutte le buste filtrate' : 'tutte le buste'} ({visibili.length}, in tutte le pagine)
        </label>
        <span className="text-text-tertiary">{gruppi.length} person{gruppi.length === 1 ? 'a' : 'e'}</span>
        <button type="button" disabled={!scelte.size || scarico} onClick={() => void scaricaZip(Array.from(scelte))}
          className="ml-auto flex items-center gap-1.5 rounded-xl bg-gold px-3 py-1.5 text-xs font-bold text-on-gold disabled:opacity-40">
          {scarico ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Archive className="h-3.5 w-3.5" aria-hidden="true" />}
          Scarica ZIP ({scelte.size})
        </button>
        {scelte.size > 0 && <button type="button" onClick={() => setScelte(new Set())} className="text-xs font-semibold text-text-secondary hover:text-text-primary">Deseleziona</button>}
      </div>

      {!gruppi.length && <p className="py-16 text-center text-sm text-text-tertiary">Nessuna busta paga corrisponde.</p>}

      <div className="space-y-2">
        {gruppi.map(g => {
          const ids = g.list.map(p => p.id)
          const aperto = filtrando || aperti.has(g.id)
          const per = new Map<number, Payslip[]>()
          g.list.forEach(p => per.set(p.year, [...(per.get(p.year) ?? []), p]))
          return (
            <section key={g.id} className="overflow-hidden rounded-xl border border-border bg-surface">
              <div className="flex items-center gap-2 px-3 py-2.5">
                <input type="checkbox" aria-label={`Scegli tutte le buste di ${g.nome}`} className="accent-gold"
                  checked={ids.every(id => scelte.has(id))} onChange={e => alterna(ids, e.target.checked)} />
                <button type="button" onClick={() => apriChiudi(g.id)} aria-expanded={aperto} className="flex min-w-0 flex-1 items-center gap-2 text-left">
                  {aperto ? <ChevronDown className="h-4 w-4 shrink-0 text-text-tertiary" aria-hidden="true" /> : <ChevronRight className="h-4 w-4 shrink-0 text-text-tertiary" aria-hidden="true" />}
                  <span className="min-w-0 flex-1 truncate text-sm font-bold text-text-primary">{g.nome}</span>
                  <span className="shrink-0 text-2xs text-text-tertiary">{g.list.length} · ultima {MONTHS[g.list[0].month - 1].slice(0, 3)} {g.list[0].year}</span>
                </button>
                <button type="button" onClick={() => void scaricaZip(ids)} disabled={scarico} aria-label={`Scarica tutte le buste di ${g.nome}`}
                  className="rounded-lg p-1.5 text-text-tertiary hover:bg-surface-hover hover:text-gold-text disabled:opacity-40"><Archive className="h-4 w-4" aria-hidden="true" /></button>
              </div>
              {aperto && (
                <div className="space-y-3 border-t border-border px-3 py-3">
                  {Array.from(per.entries()).map(([anno, list]) => (
                    <div key={anno}>
                      <p className="mb-1.5 text-xs font-bold tabular-nums text-text-secondary">{anno}</p>
                      <ul className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                        {list.map(p => (
                          <li key={p.id} className="flex items-center gap-2 rounded-lg border border-border bg-background px-3 py-2">
                            <input type="checkbox" aria-label={`Scegli ${MONTHS[p.month - 1]} ${p.year}`} className="accent-gold" checked={scelte.has(p.id)} onChange={e => alterna([p.id], e.target.checked)} />
                            <span className="min-w-0 flex-1 truncate text-sm text-text-primary">{MONTHS[p.month - 1]}</span>
                            <button onClick={() => download(p)} disabled={downloading === p.id} aria-label={`Scarica ${MONTHS[p.month - 1]} ${p.year} di ${g.nome}`}
                              className="rounded-lg p-1.5 text-text-tertiary hover:bg-surface-hover hover:text-gold-text disabled:opacity-50">
                              {downloading === p.id ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Download className="h-4 w-4" aria-hidden="true" />}
                            </button>
                            <DeleteButton payslipId={p.id} />
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )
        })}
      </div>
    </div>
  )
}
