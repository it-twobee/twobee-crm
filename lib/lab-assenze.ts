/**
 * §577 — Ferie e permessi cumulati di una risorsa, dalle richieste approvate nel tool.
 *
 * Il cedolino Ranocchi porta i residui, ma il tool non li legge: qui si conta ciò che il tool sa — le
 * richieste approvate (`hr_requests`) contro il diritto annuo del contratto (`employee_contracts`).
 * Senza contratto il diritto è n/d (mai 26 giorni inventati); le richieste godute si contano lo stesso.
 * Ferie in giorni lavorativi (lun–ven), permessi in ore: un permesso a giornata intera vale 8 ore.
 */
const r2 = (n: number) => Math.round(n * 100) / 100
const DAY = 86_400_000
const iso = (v: unknown) => (typeof v === 'string' ? v.slice(0, 10) : '')

export type RichiestaAssenza = { type: string; status: string; start_date: unknown; end_date: unknown; is_full_day?: unknown; start_time?: unknown; end_time?: unknown }
export type ContrattoAssenze = { annual_vacation_days: unknown; annual_leave_hours: unknown } | null

/** Giorni lavorativi (lun–ven) fra due date comprese, ristretti a [da, a]. */
export function giorniLavorativi(start: string, end: string, da: string, a: string): number {
  const s = start > da ? start : da, e = end < a ? end : a
  if (!s || !e || s > e) return 0
  let n = 0
  for (let t = Date.parse(s); t <= Date.parse(e); t += DAY) { const d = new Date(t).getUTCDay(); if (d !== 0 && d !== 6) n++ }
  return n
}

const ore = (t: unknown) => { const m = /^(\d{2}):(\d{2})/.exec(String(t ?? '')); return m ? Number(m[1]) + Number(m[2]) / 60 : null }

export type VoceAssenza = { dirittoAnno: number | null; maturato: number | null; goduto: number; programmato: number; residuo: number | null }
export type SaldoAssenze = { ferie: VoceAssenza; permessi: VoceAssenza; inAttesa: number }

/**
 * `mese` = «YYYY-MM-01». Goduto = fino alla fine del mese guardato e non oltre oggi; programmato = approvato più avanti
 * nell'anno. Il maturato è pro rata sui mesi dell'anno (diritto × mese/12): è la regola del tool, non quella del CCNL.
 */
export function saldoAssenze(contratto: ContrattoAssenze, richieste: RichiestaAssenza[], mese: string, oggi: string): SaldoAssenze {
  const anno = mese.slice(0, 4), inizio = `${anno}-01-01`, fine = `${anno}-12-31`
  const finoA = (() => { const [y, m] = mese.split('-').map(Number); const e = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); return e < oggi ? e : oggi })()
  const diritto = (v: unknown) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v))
  let fGod = 0, fProg = 0, pGod = 0, pProg = 0, attesa = 0
  for (const r of richieste) {
    if (r.type !== 'ferie' && r.type !== 'permesso') continue
    const s = iso(r.start_date), e = iso(r.end_date) || s
    if (!s || e < inizio || s > fine) continue
    if (r.status === 'pending') { attesa++; continue }
    if (r.status !== 'approved') continue
    const giorni = (a: string, b: string) => giorniLavorativi(s, e, a, b)
    const oreGiorno = r.is_full_day === false ? Math.max(0, (ore(r.end_time) ?? 0) - (ore(r.start_time) ?? 0)) : 8
    const goduti = giorni(inizio, finoA), tutti = giorni(inizio, fine)
    if (r.type === 'ferie') { fGod += goduti; fProg += tutti - goduti } else { pGod += goduti * oreGiorno; pProg += (tutti - goduti) * oreGiorno }
  }
  const mm = Number(mese.slice(5, 7))
  const voce = (dir: number | null, god: number, prog: number): VoceAssenza => ({
    dirittoAnno: dir, maturato: dir == null ? null : r2(dir * mm / 12), goduto: r2(god), programmato: r2(prog),
    residuo: dir == null ? null : r2(dir - god - prog),
  })
  return {
    ferie: voce(contratto ? diritto(contratto.annual_vacation_days) : null, fGod, fProg),
    permessi: voce(contratto ? diritto(contratto.annual_leave_hours) : null, pGod, pProg),
    inAttesa: attesa,
  }
}
