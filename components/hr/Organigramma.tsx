'use client'

/**
 * §521 — l'organigramma come grafico: ogni unità è un nodo, si trascina dove
 * serve e si collega a quella da cui dipende. Chi non è admin lo guarda e basta.
 * Le regole (disposizione, cicli) stanno in `lib/org-chart.ts`.
 */
import { useMemo, useRef, useState } from 'react'
import { Crown, GripVertical, LayoutTemplate, Loader2, Minus, Pencil, Plus, Search, Star, Trash2, UserPlus, X } from 'lucide-react'
import { toast } from 'sonner'
import { getInitials } from '@/lib/utils'
import { SUPER_ADMIN_EMAILS } from '@/lib/permissions'
import { NODO_W, collegamenti, faCiclo, posizioni } from '@/lib/org-chart'
import { createOrgUnit, updateOrgUnit, deleteOrgUnit, addOrgMember, removeOrgMember } from '@/app/actions/org'
import type { Profile, OrgUnit, OrgMember } from '@/lib/types/database'

const COLORS = ['var(--color-success)', 'var(--color-warning)', 'var(--color-accent)', 'var(--color-info)', 'var(--color-gold-text)', 'var(--color-error)']
const CARD_H = 360
/** il segno di una persona trascinata fra le aree */
const MIME = 'application/x-twobee-persona'

function Avatar({ p, size = 'md' }: { p: Profile; size?: 'sm' | 'md' }) {
  const dim = size === 'sm' ? 'w-7 h-7' : 'w-8 h-8'
  return (
    <div className={`${dim} rounded-full bg-gold/20 border border-gold/30 flex items-center justify-center text-gold-text text-xs font-bold shrink-0 overflow-hidden`}>
      {p.avatar_url ? <img src={p.avatar_url} className="w-full h-full object-cover" alt="" /> : getInitials(p.full_name)}
    </div>
  )
}

export function Organigramma({ profiles, units: initialUnits, members: initialMembers, isAdmin }: {
  profiles: Profile[]
  units: OrgUnit[]
  members: OrgMember[]
  isAdmin: boolean
}) {
  const [units, setUnits] = useState(initialUnits)
  const [members, setMembers] = useState(initialMembers)
  const [busy, setBusy] = useState(false)
  const [addingTo, setAddingTo] = useState<string | null>(null)
  const [modifica, setModifica] = useState<string | null>(null)
  const [drag, setDrag] = useState<{ id: string; x: number; y: number } | null>(null)
  const [zoom, setZoom] = useState(1)
  const [cerca, setCerca] = useState('')
  const [sopra, setSopra] = useState<string | null>(null)
  const partenza = useRef<{ id: string; sx: number; sy: number; ox: number; oy: number } | null>(null)

  const profileById = (id: string | null) => profiles.find(p => p.id === id) ?? null
  const leaders = profiles.filter(p => SUPER_ADMIN_EMAILS.includes(p.email) || p.app_role === 'super_admin' || p.app_role === 'admin')
  const pos = useMemo(() => posizioni(units), [units])
  const archi = useMemo(() => collegamenti(units), [units])
  const dove = (id: string) => drag?.id === id ? drag : pos.get(id) ?? { x: 0, y: 0 }
  const larghezza = Math.max(640, ...units.map(u => dove(u.id).x + NODO_W + 48))
  const altezza = Math.max(CARD_H + 48, ...units.map(u => dove(u.id).y + CARD_H + 48))

  const patchUnit = async (id: string, updates: Partial<OrgUnit>) => {
    const prima = units
    setUnits(p => p.map(u => u.id === id ? { ...u, ...updates } : u))
    try { await updateOrgUnit(id, updates as never) } catch (e) { setUnits(prima); toast.error((e as Error).message) }
  }

  const aggiungi = async (padre: string | null) => {
    setBusy(true)
    try {
      const u = await createOrgUnit('Nuova unità', COLORS[units.length % COLORS.length], units.length, padre)
      if (u) setUnits(prev => [...prev, u as OrgUnit])
    } catch (e) { toast.error((e as Error).message) }
    setBusy(false)
  }

  const elimina = async (id: string) => {
    if (!confirm('Eliminare questa area? Le aree che ne dipendono restano, senza un capo.')) return
    setModifica(null)
    setUnits(prev => prev.filter(u => u.id !== id).map(u => u.parent_id === id ? { ...u, parent_id: null } : u))
    setMembers(prev => prev.filter(m => m.unit_id !== id))
    try { await deleteOrgUnit(id) } catch (e) { toast.error((e as Error).message) }
  }

  const addMember = async (unitId: string, profileId: string) => {
    if (!members.some(m => m.unit_id === unitId && m.profile_id === profileId)) {
      try { const m = await addOrgMember(unitId, profileId, null); if (m) setMembers(prev => [...prev, m as OrgMember]) }
      catch (e) { toast.error((e as Error).message) }
    }
    setAddingTo(null)
  }

  const removeMember = async (m: OrgMember) => {
    setMembers(prev => prev.filter(x => x.id !== m.id))
    try { await removeOrgMember(m.id) } catch (e) { toast.error((e as Error).message) }
  }

  /* un manager è anche membro della sua area: scegliere il referente lo mette dentro, senza un secondo passaggio */
  const scegliManager = async (unitId: string, profileId: string | null) => {
    await patchUnit(unitId, { lead_id: profileId })
    if (profileId && !members.some(m => m.unit_id === unitId && m.profile_id === profileId)) await addMember(unitId, profileId)
  }

  /* una persona si sposta fra le aree trascinandola: dalla vecchia alla nuova in un gesto */
  const sposta = async (profileId: string, memberId: string | null, verso: string) => {
    if (members.some(m => m.unit_id === verso && m.profile_id === profileId)) return
    try {
      const nuovo = await addOrgMember(verso, profileId, null)
      if (nuovo) setMembers(prev => [...prev.filter(m => m.id !== memberId), nuovo as OrgMember])
      if (memberId) await removeOrgMember(memberId)
    } catch (e) { toast.error((e as Error).message) }
  }
  const rilascia = (e: React.DragEvent, verso: string) => {
    setSopra(null)
    const raw = e.dataTransfer.getData(MIME)
    if (!raw || !isAdmin) return
    e.preventDefault()
    try { const d = JSON.parse(raw) as { profileId: string; memberId: string | null }; void sposta(d.profileId, d.memberId, verso) } catch { /* segno non nostro */ }
  }
  const trascina = (e: React.DragEvent, profileId: string, memberId: string | null) => {
    e.dataTransfer.setData(MIME, JSON.stringify({ profileId, memberId }))
    e.dataTransfer.effectAllowed = 'move'
  }

  const senzaArea = profiles.filter(p => p.is_active !== false && !members.some(m => m.profile_id === p.id) && !units.some(u => u.lead_id === p.id)
    && (!cerca.trim() || p.full_name.toLowerCase().includes(cerca.trim().toLowerCase())))

  const riordina = async () => {
    if (!confirm('Disporre di nuovo tutte le aree in automatico?')) return
    setBusy(true)
    setUnits(prev => prev.map(u => ({ ...u, pos_x: null, pos_y: null })))
    try { for (const u of units) await updateOrgUnit(u.id, { pos_x: null, pos_y: null }) } catch (e) { toast.error((e as Error).message) }
    setBusy(false)
  }

  const giu = (e: React.PointerEvent, id: string) => {
    if (!isAdmin) return
    const p = pos.get(id)!
    e.currentTarget.setPointerCapture(e.pointerId)
    partenza.current = { id, sx: e.clientX, sy: e.clientY, ox: p.x, oy: p.y }
    setDrag({ id, x: p.x, y: p.y })
  }
  const muovi = (e: React.PointerEvent) => {
    const s = partenza.current
    if (!s) return
    const snap = (v: number) => Math.max(0, Math.round(v / 10) * 10)
    setDrag({ id: s.id, x: snap(s.ox + (e.clientX - s.sx) / zoom), y: snap(s.oy + (e.clientY - s.sy) / zoom) })
  }
  const su = () => {
    const s = partenza.current, d = drag
    partenza.current = null; setDrag(null)
    if (s && d && (d.x !== s.ox || d.y !== s.oy)) void patchUnit(s.id, { pos_x: d.x, pos_y: d.y })
  }

  const inModifica = units.find(u => u.id === modifica) ?? null

  return (
    <div className="space-y-4">
      {leaders.length > 0 && (
        <div className="bg-surface border border-gold/20 rounded-xl p-4">
          <p className="text-2xs font-black uppercase tracking-wider text-gold-text mb-3">Leadership</p>
          <div className="flex flex-wrap gap-3">
            {leaders.map(p => (
              <div key={p.id} className="flex items-center gap-2.5 bg-background border border-border rounded-xl px-3 py-2">
                <Avatar p={p} />
                <div className="min-w-0">
                  <div className="flex items-center gap-1">
                    <p className="text-sm font-bold text-text-primary truncate">{p.full_name}</p>
                    {SUPER_ADMIN_EMAILS.includes(p.email) && <Crown className="w-3 h-3 text-gold-text shrink-0" />}
                  </div>
                  <p className="text-2xs text-text-secondary truncate">{p.job_title ?? p.app_role}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {isAdmin && (
          <>
            <button onClick={() => void aggiungi(null)} disabled={busy}
              className="flex items-center gap-2 px-3 py-2 bg-gold text-on-gold font-bold rounded-lg hover:bg-gold/90 transition-colors disabled:opacity-50 text-sm">
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />} Aggiungi area
            </button>
            <button onClick={() => void riordina()} disabled={busy || !units.length}
              className="flex items-center gap-2 px-3 py-2 border border-border-interactive rounded-lg text-sm font-semibold text-text-secondary hover:bg-surface-hover disabled:opacity-40">
              <LayoutTemplate className="w-4 h-4" /> Disponi in automatico
            </button>
          </>
        )}
        <div className="ml-auto flex items-center gap-1" role="group" aria-label="Zoom">
          <button onClick={() => setZoom(z => Math.max(0.5, Math.round((z - 0.1) * 10) / 10))} aria-label="Riduci" className="rounded-lg border border-border p-1.5 text-text-secondary hover:bg-surface-hover"><Minus className="h-4 w-4" /></button>
          <button onClick={() => setZoom(1)} className="min-w-12 rounded-lg border border-border px-2 py-1 text-xs font-semibold tabular-nums text-text-secondary hover:bg-surface-hover">{Math.round(zoom * 100)}%</button>
          <button onClick={() => setZoom(z => Math.min(1.2, Math.round((z + 0.1) * 10) / 10))} aria-label="Ingrandisci" className="rounded-lg border border-border p-1.5 text-text-secondary hover:bg-surface-hover"><Plus className="h-4 w-4" /></button>
        </div>
        <p className="w-full text-2xs text-text-tertiary">
          {isAdmin ? 'Trascina un\'area dalla maniglia · trascina una persona da un’area all’altra · il manager si sceglie sulla scheda.' : 'Le linee vanno da chi coordina a chi dipende.'}
        </p>
      </div>

      {isAdmin && units.length > 0 && (
        <section aria-label="Persone senza area" className="rounded-xl border border-border bg-surface p-3">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <h3 className="text-xs font-bold text-text-primary">Senza area <span className="text-text-tertiary">({senzaArea.length})</span></h3>
            <div className="relative ml-auto w-48">
              <Search className="absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-text-tertiary" aria-hidden="true" />
              <input value={cerca} onChange={e => setCerca(e.target.value)} placeholder="Cerca…" aria-label="Cerca una persona"
                className="w-full rounded-lg border border-border-interactive bg-background py-1 pl-7 pr-2 text-xs text-text-primary" />
            </div>
          </div>
          {senzaArea.length ? (
            <div className="flex flex-wrap gap-1.5">
              {senzaArea.map(p => (
                <span key={p.id} draggable onDragStart={e => trascina(e, p.id, null)}
                  className="flex cursor-grab items-center gap-1.5 rounded-full border border-border bg-background py-0.5 pl-0.5 pr-2.5 text-xs font-semibold text-text-primary active:cursor-grabbing">
                  <Avatar p={p} size="sm" />{p.full_name}
                </span>
              ))}
            </div>
          ) : <p className="text-2xs text-text-tertiary">Tutti hanno un’area. Trascina da qui una persona sull’area dove lavora.</p>}
        </section>
      )}

      {!units.length ? (
        <p className="rounded-xl border border-dashed border-border py-16 text-center text-sm text-text-secondary">Nessuna area. {isAdmin ? 'Aggiungine una per cominciare.' : ''}</p>
      ) : (
        <div className="overflow-auto rounded-2xl border border-border bg-background" style={{ maxHeight: '75vh' }}>
          <div style={{ width: larghezza * zoom, height: altezza * zoom }}>
          <div className="relative origin-top-left" style={{ width: larghezza, height: altezza, transform: `scale(${zoom})` }}>
            <svg className="pointer-events-none absolute inset-0" width={larghezza} height={altezza} aria-hidden="true">
              {archi.map(a => {
                const p = dove(a.da), c = dove(a.a)
                const x1 = p.x + NODO_W / 2, y1 = p.y + CARD_H, x2 = c.x + NODO_W / 2, y2 = c.y
                const m = (y1 + y2) / 2
                return <path key={`${a.da}-${a.a}`} d={`M${x1},${y1} C${x1},${m} ${x2},${m} ${x2},${y2}`} fill="none" stroke="var(--color-border-strong)" strokeWidth="2" />
              })}
            </svg>
            {units.map(unit => {
              const { x, y } = dove(unit.id)
              const unitMembers = members.filter(m => m.unit_id === unit.id)
              const lead = profileById(unit.lead_id)
              const assignable = profiles.filter(p => !unitMembers.some(m => m.profile_id === p.id))
              const mosso = drag?.id === unit.id
              return (
                <article key={unit.id} style={{ left: x, top: y, width: NODO_W, height: CARD_H }}
                  onDragOver={e => { if (isAdmin && e.dataTransfer.types.includes(MIME)) { e.preventDefault(); setSopra(unit.id) } }}
                  onDragLeave={() => setSopra(s => s === unit.id ? null : s)} onDrop={e => rilascia(e, unit.id)}
                  className={`absolute flex flex-col overflow-hidden rounded-xl border bg-surface ${mosso ? 'z-20 border-gold shadow-lg' : sopra === unit.id ? 'z-10 border-gold ring-2 ring-gold/40' : 'z-10 border-border'}`}>
                  <header onPointerDown={e => giu(e, unit.id)} onPointerMove={muovi} onPointerUp={su} onPointerCancel={su}
                    className={`flex items-center gap-2 border-b border-border px-3 py-2.5 ${isAdmin ? 'cursor-grab touch-none active:cursor-grabbing' : ''}`}
                    style={{ background: `color-mix(in srgb, ${unit.color} 8%, transparent)` }}>
                    {isAdmin && <GripVertical className="h-4 w-4 shrink-0 text-text-tertiary" aria-label="Trascina" />}
                    <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: unit.color }} />
                    {isAdmin ? (
                      <input key={unit.id + unit.name} defaultValue={unit.name} aria-label="Nome dell’area" onPointerDown={e => e.stopPropagation()}
                        onBlur={e => { const v = e.target.value.trim(); if (v && v !== unit.name) void patchUnit(unit.id, { name: v }) }}
                        onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
                        className="min-w-0 flex-1 truncate rounded bg-transparent px-1 text-sm font-black text-text-primary focus:bg-background focus:outline-none" />
                    ) : <h3 className="min-w-0 flex-1 truncate text-sm font-black text-text-primary">{unit.name}</h3>}
                    {isAdmin && (
                      <button onPointerDown={e => e.stopPropagation()} onClick={() => setModifica(unit.id)} aria-label={`Altre opzioni di ${unit.name}`}
                        className="rounded p-1 text-text-secondary hover:bg-surface-hover hover:text-text-primary"><Pencil className="h-3.5 w-3.5" /></button>
                    )}
                  </header>

                  <div className="border-b border-border px-3 py-2.5">
                    <p className="mb-1 flex items-center gap-1 text-2xs font-bold uppercase tracking-wider text-gold-text"><Star className="h-3 w-3" aria-hidden="true" />Manager</p>
                    {isAdmin ? (
                      <div className="flex items-center gap-2">
                        {lead && <Avatar p={lead} />}
                        <select value={unit.lead_id ?? ''} onChange={e => void scegliManager(unit.id, e.target.value || null)} aria-label={`Manager di ${unit.name}`}
                          className="min-w-0 flex-1 rounded-lg border border-border-interactive bg-background px-2 py-1.5 text-xs font-semibold text-text-primary">
                          <option value="">Scegli il manager…</option>
                          {profiles.filter(p => p.is_active !== false).map(p => <option key={p.id} value={p.id}>{p.full_name}</option>)}
                        </select>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2">{lead && <Avatar p={lead} />}<span className="text-sm font-bold text-text-primary">{lead ? lead.full_name : 'Nessun manager'}</span></div>
                    )}
                    {unit.responsibilities && <p className="mt-1.5 line-clamp-2 text-2xs text-text-secondary">{unit.responsibilities}</p>}
                  </div>

                  <p className="px-3 pt-2 text-2xs font-bold uppercase tracking-wider text-text-tertiary">Team · {unitMembers.filter(m => m.profile_id !== unit.lead_id).length}</p>
                  <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto px-3 py-1.5">
                    {!unitMembers.filter(m => m.profile_id !== unit.lead_id).length && <li className="text-2xs text-text-tertiary">{isAdmin ? 'Trascina qui una persona, o aggiungila sotto.' : 'Nessun dipendente'}</li>}
                    {unitMembers.filter(m => m.profile_id !== unit.lead_id).map(m => {
                      const p = profileById(m.profile_id)
                      if (!p) return null
                      return (
                        <li key={m.id} draggable={isAdmin} onDragStart={e => trascina(e, p.id, m.id)} className={`group flex items-center gap-2 rounded-lg px-1 py-0.5 ${isAdmin ? 'cursor-grab hover:bg-surface-hover active:cursor-grabbing' : ''}`}>
                          <Avatar p={p} size="sm" />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-xs font-semibold text-text-primary">{p.full_name}</span>
                            <span className="block truncate text-2xs text-text-secondary">{m.role_in_unit ?? p.job_title ?? p.app_role}</span>
                          </span>
                          {isAdmin && <button onClick={() => void removeMember(m)} aria-label={`Togli ${p.full_name}`} className="text-text-secondary opacity-0 hover:text-error group-hover:opacity-100 focus:opacity-100"><X className="h-3.5 w-3.5" /></button>}
                        </li>
                      )
                    })}
                  </ul>
                  {isAdmin && (
                    <footer className="flex items-center gap-2 border-t border-border px-3 py-2">
                      {addingTo === unit.id ? (
                        <select autoFocus onChange={e => e.target.value && void addMember(unit.id, e.target.value)} onBlur={() => setAddingTo(null)}
                          className="w-full rounded-lg border border-gold/40 bg-background px-2 py-1 text-xs text-text-primary focus:outline-none">
                          <option value="">Seleziona persona…</option>
                          {assignable.map(p => <option key={p.id} value={p.id}>{p.full_name}</option>)}
                        </select>
                      ) : (
                        <>
                          <button onClick={() => setAddingTo(unit.id)} className="flex items-center gap-1 text-2xs font-semibold text-text-secondary hover:text-gold-text"><UserPlus className="h-3.5 w-3.5" />Persona</button>
                          <button onClick={() => void aggiungi(unit.id)} disabled={busy} className="ml-auto flex items-center gap-1 text-2xs font-semibold text-text-secondary hover:text-gold-text"><Plus className="h-3.5 w-3.5" />Sotto-area</button>
                        </>
                      )}
                    </footer>
                  )}
                </article>
              )
            })}
          </div>
          </div>
        </div>
      )}

      {isAdmin && inModifica && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-scrim p-4" onClick={e => { if (e.target === e.currentTarget) setModifica(null) }}>
          <div role="dialog" aria-label="Modifica unità" className="w-full max-w-md space-y-3 rounded-2xl border border-border bg-surface p-5 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-text-primary">Modifica unità</h2>
              <button onClick={() => setModifica(null)} aria-label="Chiudi" className="text-text-tertiary hover:text-text-primary"><X className="h-4 w-4" /></button>
            </div>
            <label className="block text-xs font-semibold text-text-secondary">Nome
              <input key={inModifica.id} defaultValue={inModifica.name} onBlur={e => { const v = e.target.value.trim(); if (v && v !== inModifica.name) void patchUnit(inModifica.id, { name: v }) }}
                className="mt-1 w-full rounded-lg border border-border-interactive bg-background px-3 py-2 text-sm text-text-primary" />
            </label>
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-text-secondary">Colore</span>
              {COLORS.map(c => <button key={c} onClick={() => void patchUnit(inModifica.id, { color: c })} aria-label="Scegli colore"
                className={`h-5 w-5 rounded-full border-2 ${inModifica.color === c ? 'border-text-primary' : 'border-border'}`} style={{ background: c }} />)}
            </div>
            <label className="block text-xs font-semibold text-text-secondary">Responsabilità
              <textarea key={`r-${inModifica.id}`} defaultValue={inModifica.responsibilities ?? ''} rows={3} placeholder="Di cosa risponde questa unità…"
                onBlur={e => e.target.value !== (inModifica.responsibilities ?? '') && void patchUnit(inModifica.id, { responsibilities: e.target.value })}
                className="mt-1 w-full resize-none rounded-lg border border-border-interactive bg-background px-3 py-2 text-sm text-text-primary" />
            </label>
            <label className="block text-xs font-semibold text-text-secondary">Referente
              <select value={inModifica.lead_id ?? ''} onChange={e => void patchUnit(inModifica.id, { lead_id: e.target.value || null })}
                className="mt-1 w-full rounded-lg border border-border-interactive bg-background px-3 py-2 text-sm text-text-primary">
                <option value="">— Nessuno —</option>
                {profiles.map(p => <option key={p.id} value={p.id}>{p.full_name}</option>)}
              </select>
            </label>
            <label className="block text-xs font-semibold text-text-secondary">Dipende da
              <select value={inModifica.parent_id ?? ''} onChange={e => void patchUnit(inModifica.id, { parent_id: e.target.value || null })}
                className="mt-1 w-full rounded-lg border border-border-interactive bg-background px-3 py-2 text-sm text-text-primary">
                <option value="">— In cima —</option>
                {units.filter(u => u.id !== inModifica.id && !faCiclo(units, inModifica.id, u.id)).map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
              </select>
            </label>
            <div className="flex items-center gap-3 pt-1">
              <button onClick={() => void patchUnit(inModifica.id, { pos_x: null, pos_y: null })} className="text-xs font-semibold text-text-secondary hover:text-text-primary">Riporta alla posizione automatica</button>
              <button onClick={() => void elimina(inModifica.id)} className="ml-auto flex items-center gap-1 text-xs font-semibold text-error"><Trash2 className="h-3.5 w-3.5" />Elimina</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
