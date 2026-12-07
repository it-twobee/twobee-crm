import { matchingPlan, type MatchMovement, type MatchDocument } from '@/lib/lab-matching'
export type MatchSuggestion = { id: string; movements: string[]; invoices: string[]; score: number; level: 'alta' | 'media' | 'bassa'; reasons: string[]; warnings: string[]; total: number; currency: string; exact: boolean }
export type SuggestionHistory = { status: string; verified_at: string | null; items: { tx_id: string; invoice_id: string }[] }
type Signal = { movement: MatchMovement; invoice: MatchDocument; name: number; reference: boolean; score: number; reasons: string[]; warnings: string[]; datePoints: number; strongIdentity: boolean }
const cents = (n: number) => Math.round(n * 100)
const normalize = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
const ignored = new Set(['srl', 'srls', 'spa', 'sas', 'snc', 'ltd', 'limited', 'inc', 'llc', 'societa', 'company', 'the', 'studio', 'group', 'gruppo', 'services', 'servizi', 'italia', 'italy', 'ireland', 'emessa', 'ricevuta', 'fpr'])
const words = (s: string) => Array.from(new Set(normalize(s).split(/\s+/).filter(w => w.length >= 3 && /[a-z]/.test(w) && !ignored.has(w))))
function closeWord(a: string, b: string) {
  if (a === b) return 1
  if (a.length >= 5 && b.length >= 5 && Math.min(a.length, b.length) / Math.max(a.length, b.length) >= .7 && (a.startsWith(b) || b.startsWith(a))) return .82
  if (a.length < 5 || b.length < 5 || a.length > 48 || b.length > 48 || Math.abs(a.length - b.length) > 2) return 0
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) { const current = [i]; for (let j = 1; j <= b.length; j++) current[j] = Math.min(current[j - 1] + 1, previous[j] + 1, previous[j - 1] + Number(a[i - 1] !== b[j - 1])); previous = current }
  return previous[b.length] <= (Math.min(a.length, b.length) >= 9 ? 2 : 1) ? .78 : 0
}
const brands = [['meta', 'facebook', 'facebk'], ['google'], ['ovh', 'ovhcloud'], ['microsoft'], ['amazon'], ['asana'], ['slack'], ['canva'], ['openai', 'chatgpt'], ['anthropic', 'claude']]
function nameSignal(name: string, text: string, cache: Map<string, string[]>) {
  const tokens = (s: string) => { const found = cache.get(s); if (found) return found; const value = words(s); cache.set(s, value); return value }
  const a = tokens(name), b = tokens(text)
  if (!a.length || !b.length) return { value: 0, approximate: false, brand: false, compact: false }
  const hits = a.map(w => Math.max(0, ...b.map(x => closeWord(w, x))))
  const brand = brands.some(names => a.some(w => names.includes(w)) && b.some(w => names.includes(w)))
  const coverage = hits.reduce((s, n) => s + n, 0) / a.length
  const joined = a.join(''), hay = normalize(text).replaceAll(' ', '')
  const compact = coverage < .95 && joined.length >= 7 && (hay.includes(joined) || a.length === 2 && hay.includes([...a].reverse().join('')))
  const value = Math.max(coverage, brand ? .9 : 0, compact ? 1 : 0)
  return { value, approximate: !brand && !compact && hits.some(n => n > 0 && n < 1), brand, compact }
}
function documentReference(number: string, text: string) {
  const raw = number.trim(), hay = normalize(text)
  if (!raw || !/\d/.test(raw)) return false
  // Il riferimento del pagamento Meta compare in causale come FACEBK *<codice>.
  const metaReference = raw.match(/^facebk[\s*:-]*([a-z0-9]{6,})$/i)?.[1]
    ?? (/^(?=.*[a-z])(?=.*\d)[a-z0-9]{8,16}$/i.test(raw) ? raw : undefined)
  if (metaReference && new RegExp(`(?:^|[^a-z0-9])facebk[\\s*:-]*${metaReference}(?:$|[^a-z0-9])`, 'i').test(text)) return true
  const code = raw.match(/\d+\s*[\/-]\s*\d{2,4}/)?.[0]
  if (code && !/\d+\s*[\/-]\s*\d+\s*[\/-]\s*\d+/.test(raw)) {
    const [first, last] = code.split(/[\/-]/).map(s => s.trim().replace(/^0+(?=\d)/, ''))
    return new RegExp(`(?:^|[^a-z0-9/\\-]|\\bfpr\\s*)0*${first}\\s*[/\\-]\\s*0*${last}(?:$|[^a-z0-9/\\-])`, 'i').test(text)
  }
  const normalized = normalize(raw)
  if (/^\d+$/.test(normalized)) return new RegExp(`(?:^| )(?:fattura|fatt|invoice|inv|ft) +(?:(?:n|nr|numero) +)?0*${normalized.replace(/^0+(?=\d)/, '')}(?: |$)`).test(hay)
  if (normalized.length < 4) return false
  const escaped = normalized.split(/\s+/).map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join(' +')
  return new RegExp(`(?:^| )${escaped}(?: |$)`).test(hay)
}
const entityName = (d: MatchDocument) => (d.counterpartyName ?? d.label.split('·').slice(1).join('·')) || d.label
const historyKey = (m: MatchMovement, d: MatchDocument) => `${normalize(m.label)}|${words(entityName(d)).join(' ')}`
function verifiedAliases(movements: MatchMovement[], invoices: MatchDocument[], history: SuggestionHistory[]) {
  const byMovement = new Map(movements.map(m => [m.id, m])), byInvoice = new Map(invoices.map(d => [d.id, d]))
  const subjects = new Map<string, Set<string>>(), samples = new Map<string, { movements: Set<string>; invoices: Set<string>; bank: string }>()
  const generic = new Set(['bonifico', 'pagamento', 'transfer', 'card', 'carta', 'accredito', 'addebito', 'saldo', 'rimborso', 'payment', 'pay'])
  for (const h of history.filter(h => h.status === 'active' && h.verified_at)) for (const item of h.items) {
    const m = byMovement.get(item.tx_id), d = byInvoice.get(item.invoice_id)
    if (!m || !d || !words(m.label).some(w => !generic.has(w)) || /\b(paypal|stripe|sumup|satispay)\b/.test(normalize(m.label))) continue
    const bank = normalize(m.label), subject = words(entityName(d)).join(' ')
    if (!subject) continue
    if (!subjects.has(bank)) subjects.set(bank, new Set())
    subjects.get(bank)!.add(subject)
    const key = historyKey(m, d), sample = samples.get(key) ?? { movements: new Set<string>(), invoices: new Set<string>(), bank }
    sample.movements.add(m.id); sample.invoices.add(d.id); samples.set(key, sample)
  }
  return new Map(Array.from(samples).filter(([, s]) => s.movements.size >= 2 && s.invoices.size >= 2 && subjects.get(s.bank)?.size === 1).map(([key, s]) => [key, s.invoices.size]))
}
function signal(m: MatchMovement, d: MatchDocument, cache: Map<string, string[]>, aliases: Map<string, number>): Signal {
  const name = nameSignal(entityName(d), `${m.label} ${m.description ?? ''}`, cache)
  const precedents = aliases.get(historyKey(m, d)) ?? 0
  const identity = Math.max(name.value, precedents ? .9 : 0)
  const memo = [m.description, m.reference].filter(Boolean).join(' ')
  const reference = documentReference(d.number ?? '', memo)
    || !!d.paymentReference && documentReference(d.paymentReference, memo)
  const exact = cents(m.available!) === cents(d.remaining!), delta = Math.abs(cents(m.available!) - cents(d.remaining!))
  const reasons: string[] = [], warnings: string[] = []
  let amountPoints = 0
  if (exact) { amountPoints = 45; reasons.push('Importo disponibile uguale al residuo fattura') }
  else if (delta <= Math.min(500, Math.max(100, cents(d.remaining!) * .01))) { amountPoints = 12; reasons.push('Importi vicini'); warnings.push('Gli importi differiscono: verifica eventuali residui, senza dedurre commissioni.') }
  /* §553 — pagata senza IVA: il bonifico è pari all'imponibile, e l'IVA si salda dopo (di solito dentro un pagamento
     successivo). È una prova più forte di «importi vicini»: l'importo spiegato al centesimo da un componente del documento. */
  const vatLeft = d.taxable != null && cents(d.taxable) === cents(m.available!) && cents(d.remaining!) > cents(d.taxable) ? Math.round((d.remaining! - d.taxable) * 100) / 100 : 0
  if (!exact && vatLeft > 0) { amountPoints = 34; reasons.push('Importo uguale all’imponibile della fattura: pagata senza IVA'); warnings.push(`Resta da saldare l’IVA: ${vatLeft.toFixed(2).replace('.', ',')} €. Il residuo resta sulla fattura.`) }
  if (!exact && amountPoints === 0 && (identity >= .8 || reference) && Math.min(m.available!, d.remaining!) / Math.max(m.available!, d.remaining!) >= .1) { amountPoints = 8; reasons.push('Possibile pagamento parziale o cumulativo') }
  if (name.compact) reasons.push('Nome riconosciuto anche senza spazi o con punteggiatura diversa')
  else if (name.value >= .95) reasons.push('Nome riconosciuto nella controparte o nella causale')
  else if (name.brand) reasons.push('Marchio riconosciuto nella controparte e nella fattura')
  else if (name.value >= .45) reasons.push(name.approximate ? 'Nome simile, con abbreviazioni o differenze di scrittura' : 'Parte del nome coincide')
  if (name.approximate) warnings.push('Il nome è simile, non identico: controlla il soggetto.')
  else if (name.value > 0 && name.value < .7) warnings.push('Il nome coincide solo in parte.')
  if (precedents) reasons.push(`Corrispondenza già usata in ${precedents} fatture verificate e movimenti distinti`)
  if (reference) reasons.push('Numero fattura riconosciuto nella causale')
  if (identity < .45 && !reference) warnings.push('Controparte non riconosciuta: l’importo da solo non identifica la fattura.')
  const gap = Math.round((Date.parse(`${m.date}T00:00:00Z`) - Date.parse(`${d.date}T00:00:00Z`)) / 86400000)
  const datePoints = gap >= 0 && gap <= 45 ? 10 : gap > 45 && gap <= 120 ? 5 : gap < -45 ? -35 : gap < 0 ? -15 : 0
  if (gap >= 0 && gap <= 120) reasons.push(`Pagamento ${gap} giorni dopo l’emissione`)
  if (gap < 0) warnings.push(`Movimento ${-gap} giorni prima dell’emissione: verifica l’anticipo.`)
  let score = Math.min(identity < .45 && !reference ? 50 : gap < -45 ? 40 : 99, Math.round(amountPoints + identity * 35 + (reference ? 25 : 0) + datePoints))
  if (name.approximate && !reference) score = Math.min(score, 79)
  return { movement: m, invoice: d, name: identity, reference, score, reasons, warnings, datePoints, strongIdentity: !name.approximate && name.value >= .9 && (name.brand || words(entityName(d)).length >= 2 || reference) }
}
/** Ranking hints, not calibrated probabilities. Every proposal must still pass the canonical share planner. */
export function suggestReconciliations(movements: MatchMovement[], invoices: MatchDocument[], anchorMovements: string[] = [], anchorInvoices: string[] = [], history: SuggestionHistory[] = [], limit = 40, payslips: { id: string; label: string; date: string; net: number }[] = []) {
  const eligibleM = movements.filter(m => !m.why && m.available != null && Number.isFinite(m.available) && m.available > 0)
  const eligibleD = invoices.filter(d => !d.why && d.remaining != null && Number.isFinite(d.remaining) && d.remaining > 0)
  const selectedM = new Set(anchorMovements), selectedD = new Set(anchorInvoices)
  if (selectedM.size > 1 && selectedD.size > 1 || anchorMovements.some(id => !eligibleM.some(m => m.id === id)) || anchorInvoices.some(id => !eligibleD.some(d => d.id === id))) return { suggestions: [] as MatchSuggestion[], limited: false }
  const recent = <T extends { id: string; date: string }>(rows: T[], ids: Set<string>) => [...rows].sort((a, b) => Number(ids.has(b.id)) - Number(ids.has(a.id)) || b.date.localeCompare(a.date) || a.id.localeCompare(b.id)).slice(0, 400)
  const ms = recent(eligibleM, selectedM), ds = recent(eligibleD, selectedD)
  let limited = eligibleM.length > ms.length || eligibleD.length > ds.length
  const aliases = verifiedAliases(movements, invoices, history)
  const signals: Signal[] = [], results = new Map<string, MatchSuggestion>()
  const cache = new Map<string, string[]>(), seen = new Set<string>()
  const scan = (left: MatchMovement[], right: MatchDocument[]) => {
    for (const m of left) for (const d of right) {
      const key = `${m.id}|${d.id}`
      if (seen.has(key) || !m.currency || m.currency !== d.currency || Math.sign(m.signedAmount) !== d.direction) continue
      if (signals.length >= 25000) { limited = true; return }
      seen.add(key); signals.push(signal(m, d, cache, aliases))
    }
  }
  if (selectedM.size) scan(ms.filter(m => selectedM.has(m.id)), ds)
  if (selectedD.size) scan(ms, ds.filter(d => selectedD.has(d.id)))
  scan(ms, ds)
  let singles = 0, groups = 0
  const add = (items: Signal[], group: boolean) => {
    const mids = Array.from(new Set(items.map(s => s.movement.id))).sort(), dids = Array.from(new Set(items.map(s => s.invoice.id))).sort()
    if (anchorMovements.some(id => !mids.includes(id)) || anchorInvoices.some(id => !dids.includes(id))) return
    if (group ? groups >= 800 : singles >= 800) { limited = true; return }
    const plan = matchingPlan(ms, ds, mids, dids)
    if (plan.issues.length) return
    const exact = plan.movementRemainders.every(r => r.amount === 0) && plan.documentRemainders.every(r => r.amount === 0)
    const name = items.reduce((n, s) => n + s.name, 0) / items.length
    let score = group ? Math.round(45 + 35 * name + items.reduce((n, s) => n + s.datePoints, 0) / items.length + (items.every(s => s.reference) ? 20 : 0)) : items[0].score
    const warnings = Array.from(new Set(items.flatMap(s => s.warnings)))
    if (items.some(s => s.datePoints === -35)) score = Math.min(score, 40)
    if (name < .45 && !items.every(s => s.reference)) score = Math.min(score, 50)
    if (items.some(s => s.warnings.some(w => w.startsWith('Il nome è simile'))) && !items.every(s => s.reference)) score = Math.min(score, 79)
    if (score < 38) return
    const reasons = group ? [mids.length === 1 ? 'La somma dei residui fattura coincide con il movimento' : 'La somma dei movimenti coincide con il residuo fattura', ...Array.from(new Set(items.flatMap(s => s.reasons).filter(r => !r.startsWith('Importo') && !r.startsWith('Pagamento'))))] : [...items[0].reasons]
    if (!exact) warnings.push('La proposta lascia un residuo sul movimento o sulla fattura.')
    if (items.some(s => s.name < .7 && !s.reference)) warnings.push('Controlla ogni controparte del gruppo.')
    const id = `${mids.join(',')}|${dids.join(',')}`
    score = Math.max(0, Math.min(99, score))
    if (!results.has(id)) { if (group) groups++; else singles++ }
    results.set(id, { id, movements: mids, invoices: dids, score, level: score >= 80 && exact ? 'alta' : score >= 60 ? 'media' : 'bassa', reasons, warnings, total: plan.total, currency: items[0].movement.currency, exact })
  }
  for (const s of [...signals].sort((a, b) => b.score - a.score || a.movement.id.localeCompare(b.movement.id) || a.invoice.id.localeCompare(b.invoice.id))) add([s], false)
  const combinations = (pool: Signal[], amount: (s: Signal) => number, target: number) => {
    const sorted = [...pool].filter(s => s.name >= .55 || s.reference).sort((a, b) => b.score - a.score || a.movement.id.localeCompare(b.movement.id) || a.invoice.id.localeCompare(b.invoice.id))
    if (sorted.length > 12) limited = true
    const top = sorted.slice(0, 12)
    for (let i = 0; i < top.length; i++) for (let j = i + 1; j < top.length; j++) {
      const sum = amount(top[i]) + amount(top[j])
      if (sum === target) add([top[i], top[j]], true)
      if (sum < target) for (let k = j + 1; k < top.length; k++) if (sum + amount(top[k]) === target) add([top[i], top[j], top[k]], true)
    }
    const closePool = sorted.filter(s => (s.name >= .9 || s.reference) && s.movement.date >= s.invoice.date && Date.parse(s.movement.date + 'T00:00:00Z') - Date.parse(s.invoice.date + 'T00:00:00Z') <= 14 * 86400000)
    if (closePool.length > 24) limited = true
    const close = closePool.slice(0, 24)
    const suffix = new Array<number>(close.length + 1).fill(0)
    for (let i = close.length - 1; i >= 0; i--) suffix[i] = suffix[i + 1] + amount(close[i])
    let visited = 0
    const walk = (offset: number, total: number, chosen: Signal[]) => {
      if (++visited > 4096 || groups >= 800) { limited = true; return }
      if (total === target) { if (chosen.length >= 4) add(chosen, true); return }
      if (total > target || total + suffix[offset] < target) return
      for (let i = offset; i < close.length && visited <= 4096 && groups < 800; i++) {
        const next = total + amount(close[i])
        if (next <= target) walk(i + 1, next, [...chosen, close[i]])
      }
    }
    if (close.length >= 4) walk(0, 0, [])

  }
  if (selectedM.size <= 1) for (const m of ms.filter(m => !selectedM.size || selectedM.has(m.id))) combinations(signals.filter(s => s.movement.id === m.id), s => cents(s.invoice.remaining!), cents(m.available!))
  if (selectedD.size <= 1) for (const d of ds.filter(d => !selectedD.size || selectedD.has(d.id))) combinations(signals.filter(s => s.invoice.id === d.id), s => cents(s.movement.available!), cents(d.remaining!))
  /* §548 — La distinta di bonifici. «Beneficiari vari distinta» è un solo movimento che paga più persone insieme
     (stipendi e collaboratori): il nome non dice a chi, quindi i suggerimenti per nome non la vedono. Quello che
     la tradisce è la somma: se alcune ricevute di collaboratori, emesse nelle settimane prima, sommano
     esattamente l'importo, la distinta le paga. Si propone solo con somma esatta, e il peso dice quanto è unica. */
  const DISTINTA = /beneficiari vari|vari beneficiari|\bdistinta\b|bonifici? multipl/i
  type Voce = { id: string; v: number; label: string; date: string; doc?: MatchDocument }
  for (const m of ms.filter(x => x.signedAmount < 0 && DISTINTA.test(`${x.label} ${x.description ?? ''}`))) {
    if (selectedM.size && !selectedM.has(m.id)) continue
    const target = cents(m.available!)
    const t0 = Date.parse(`${m.date}T00:00:00Z`)
    const gap = (date: string) => (t0 - Date.parse(`${date}T00:00:00Z`)) / 86400000
    // una distinta paga collaboratori (ricevute, al netto della ritenuta) e dipendenti (buste paga): le piattaforme si pagano con carta
    const docs: Voce[] = ds.filter(d => d.direction === -1 && d.currency === m.currency && d.remaining != null && cents(d.remaining) >= 10000 && cents(d.remaining) <= target && !recognizedSupplier(d.counterpartyName ?? d.label)
      && gap(d.date) >= 0 && gap(d.date) <= 75).map(d => ({ id: d.id, v: cents(d.remaining!), label: d.counterpartyName ?? d.number ?? d.id, date: d.date, doc: d }))
    const slips: Voce[] = payslips.filter(x => cents(x.net) >= 10000 && cents(x.net) <= target && gap(x.date) >= 0 && gap(x.date) <= 75).map(x => ({ id: `slip:${x.id}`, v: cents(x.net), label: x.label, date: x.date }))
    const pool = [...docs, ...slips].sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id)).slice(0, 45)
    if (!pool.some(x => x.doc) || pool.length < 2) continue
    const found: Voce[][] = []
    let visited = 0
    const suffix = pool.map((_, i) => pool.slice(i).reduce((n, x) => n + x.v, 0))
    const walk = (i: number, total: number, chosen: Voce[]) => {
      if (found.length >= 6 || ++visited > 250000) return
      if (total === target) { if (chosen.length >= 2 && chosen.length <= 10 && chosen.some(x => x.doc)) found.push([...chosen]); return }
      if (i >= pool.length || total > target || total + suffix[i] < target || chosen.length >= 10) return
      chosen.push(pool[i]); walk(i + 1, total + pool[i].v, chosen); chosen.pop()
      walk(i + 1, total, chosen)
    }
    walk(0, 0, [])
    if (!found.length) continue
    if (visited > 250000) limited = true
    const unique = found.length === 1
    // a parità di somma si preferisce chi ha più persone diverse e voci più vicine al pagamento
    const ranked = found.map(g => ({ g, who: new Set(g.map(x => x.label)).size, avg: g.reduce((n, x) => n + gap(x.date), 0) / g.length }))
      .sort((a, b) => b.who - a.who || a.avg - b.avg).slice(0, 3)
    for (const r of ranked) {
      const dids = r.g.filter(x => x.doc).map(x => x.id).sort(), mids = [m.id]
      const plan = matchingPlan(ms, ds, mids, dids)
      if (plan.issues.length) continue
      const id = `${mids.join(',')}|${dids.join(',')}`
      if (results.has(id)) continue
      const withSlips = r.g.filter(x => !x.doc)
      const rest = withSlips.reduce((n, x) => n + x.v, 0) / 100
      results.set(id, { id, movements: mids, invoices: dids, score: unique ? 76 : 58, level: 'media', total: plan.total, currency: m.currency, exact: plan.movementRemainders.every(x => x.amount === 0),
        reasons: [`Distinta di pagamenti: ${r.g.map(x => x.label).join(' + ')} sommano esattamente l'importo`, ...(withSlips.length ? [`Le ricevute spiegano ${(plan.total).toFixed(2).replace('.', ',')} €; il resto (${rest.toFixed(2).replace('.', ',')} €) sono buste paga: ${withSlips.map(x => x.label).join(', ')}`] : []), `Voci emesse in media ${Math.round(r.avg)} giorni prima del pagamento`],
        warnings: [unique ? 'Controlla nella distinta che i beneficiari siano proprio questi: qui conta la somma.' : `Esistono altre ${found.length - 1} combinazioni con la stessa somma: confronta con la distinta della banca.`, ...(withSlips.length ? ['Il resto resta sul movimento: sono stipendi, non fatture.'] : [])] })
    }
  }
  const proposals = Array.from(results.values())
  const original = new Map(proposals.map(p => [p.id, p.score]))
  const rawCompeting = new Map<string, Signal[]>()
  for (const s of signals) for (const key of [`m:${s.movement.id}`, `d:${s.invoice.id}`]) { const list = rawCompeting.get(key); if (list) list.push(s); else rawCompeting.set(key, [s]) }
  const competing = new Map<string, MatchSuggestion[]>()
  for (const p of proposals) for (const key of [...p.movements.map(id => `m:${id}`), ...p.invoices.map(id => `d:${id}`)]) { const list = competing.get(key); if (list) list.push(p); else competing.set(key, [p]) }
  for (const p of proposals) {
    const rival = [...p.movements.map(id => `m:${id}`), ...p.invoices.map(id => `d:${id}`)].some(key => competing.get(key)?.some(other => other.id !== p.id && original.get(other.id)! >= original.get(p.id)! - 8))
    const rawRival = [...p.movements.map(id => `m:${id}`), ...p.invoices.map(id => `d:${id}`)].some(key => rawCompeting.get(key)?.some(s => s.score >= original.get(p.id)! - 8 && (!p.movements.includes(s.movement.id) || !p.invoices.includes(s.invoice.id))))
    if (rival || rawRival) { p.warnings.push('Esistono altri abbinamenti plausibili, anche fuori dalla selezione corrente.'); p.score = Math.min(p.score, 69); p.level = p.score >= 60 ? 'media' : 'bassa' }
  }
  /* §551 — Pagamenti uguali per fatture uguali (un canone mensile: tre addebiti da 177,88 € e tre fatture da
     177,88 €). Per importo e nome sono indistinguibili, e ognuno sembrava «in concorrenza» con gli altri.
     Ma se, messi in ordine di data, ogni pagamento segue la sua fattura (da 0 a 60 giorni dopo), l'abbinamento
     è uno solo: si propone quello, senza avviso di concorrenza, e gli incroci restano deboli. */
  const equalGroups = new Map<string, MatchSuggestion[]>()
  for (const p of proposals) {
    if (p.movements.length !== 1 || p.invoices.length !== 1 || !p.exact) continue
    const d = ds.find(x => x.id === p.invoices[0]), key = `${cents(d?.remaining ?? 0)}|${normalize(entityName(d!)).split(' ')[0] ?? ''}|${p.currency}`
    const list = equalGroups.get(key); if (list) list.push(p); else equalGroups.set(key, [p])
  }
  equalGroups.forEach(list => {
    const mids = Array.from(new Set(list.map(p => p.movements[0]))), dids = Array.from(new Set(list.map(p => p.invoices[0])))
    if (mids.length !== dids.length || mids.length < 2) return
    const mdate = (id: string) => ms.find(m => m.id === id)?.date ?? '', ddate = (id: string) => ds.find(d => d.id === id)?.date ?? ''
    const sm = [...mids].sort((a, b) => mdate(a).localeCompare(mdate(b)) || a.localeCompare(b)), sd = [...dids].sort((a, b) => ddate(a).localeCompare(ddate(b)) || a.localeCompare(b))
    const paired = new Set(sm.map((m, i) => `${m}|${sd[i]}`))
    const gaps = sm.map((m, i) => (Date.parse(`${mdate(m)}T00:00:00Z`) - Date.parse(`${ddate(sd[i])}T00:00:00Z`)) / 86400000)
    if (gaps.some(g => !Number.isFinite(g) || g < 0 || g > 60)) return
    for (const p of list) {
      const inOrder = paired.has(`${p.movements[0]}|${p.invoices[0]}`)
      if (inOrder) {
        p.warnings = p.warnings.filter(w => !w.startsWith('Esistono altri abbinamenti plausibili'))
        p.reasons = [`${mids.length} pagamenti uguali per ${mids.length} fatture uguali: in ordine di data ogni pagamento segue la sua fattura`, ...p.reasons]
        p.score = Math.max(p.score, 84); p.level = 'media'
      } else { p.score = Math.min(p.score, 45); p.level = 'bassa'; p.warnings.push('Fuori dall’ordine di data fra pagamenti e fatture uguali.') }
    }
  })
  return { suggestions: proposals.sort((a, b) => b.score - a.score || Number(b.exact) - Number(a.exact) || (a.movements.length + a.invoices.length) - (b.movements.length + b.invoices.length) || a.id.localeCompare(b.id)).slice(0, limit), limited: limited || proposals.length > limit }
}

/** Automatic scope is deliberately stricter than ranked suggestions: full 1:1, unique both ways. */
export function certainReconciliationPairs(movements: MatchMovement[], invoices: MatchDocument[]) {
  const candidates: { movementId: string; documentId: string; amount: number; reasons: string[] }[] = []
  const cache = new Map<string, string[]>()
  for (const m of movements.filter(m => !m.why && m.currency === 'EUR' && m.available != null && m.available > 0 && cents(m.available) === cents(Math.abs(m.signedAmount)))) {
    for (const d of invoices.filter(d => !d.why && !d.autoBlock && d.counterpartyName && d.number && d.remaining != null && d.remaining > 0 && (d.paid == null || d.paid === 0) && d.total != null && cents(d.remaining) === cents(d.total))) {
      if (m.currency !== d.currency || Math.sign(m.signedAmount) !== d.direction || cents(m.available!) !== cents(d.remaining!)) continue
      const gap = (Date.parse(m.date + 'T00:00:00Z') - Date.parse(d.date + 'T00:00:00Z')) / 86400000
      if (!Number.isFinite(gap) || gap < 0 || gap > 14) continue
      const s = signal(m, d, cache, new Map())
      if (!s.strongIdentity || s.warnings.length) continue
      const plan = matchingPlan(movements, invoices, [m.id], [d.id])
      if (plan.issues.length) continue
      candidates.push({ movementId: m.id, documentId: d.id, amount: plan.total, reasons: s.reasons })
    }
  }
  return candidates.filter(p => candidates.filter(q => q.movementId === p.movementId).length === 1 && candidates.filter(q => q.documentId === p.documentId).length === 1)
    .sort((a, b) => a.movementId.localeCompare(b.movementId))
}

export const counterpartyMatchStrength = (name: string, text: string) => nameSignal(name, text, new Map()).value

export const recognizedSupplier = (text: string) => { const tokens = words(text); return brands.find(group => tokens.some(t => group.includes(t)))?.[0] ?? null }

/** §539 — quanto regge un collegamento già fatto: gli stessi indizi dei suggerimenti, applicati a una coppia esistente. */
export type LinkAssessment = { score: number; level: 'alta' | 'media' | 'bassa'; reasons: string[]; warnings: string[] }
export const linkAliases = (movements: MatchMovement[], invoices: MatchDocument[], history: SuggestionHistory[]) => verifiedAliases(movements, invoices, history)
export function assessLink(movement: MatchMovement, invoice: MatchDocument, share: number, aliases: Map<string, number>): LinkAssessment {
  // il residuo di oggi tiene conto delle quote già salvate: per un collegamento esistente si confronta la quota con il totale della fattura
  const m: MatchMovement = { ...movement, available: share }
  const d: MatchDocument = { ...invoice, remaining: invoice.total ?? share }
  const s = signal(m, d, new Map(), aliases)
  const warnings = [...s.warnings]
  if (Math.sign(movement.signedAmount) !== invoice.direction) warnings.push('Il verso non torna: entrate con fatture emesse, uscite con ricevute.')
  if (movement.currency !== invoice.currency) warnings.push('Valuta diversa fra movimento e fattura.')
  const score = warnings.some(w => /verso non torna|Valuta diversa/.test(w)) ? Math.min(s.score, 20) : s.score
  return { score, level: score >= 80 ? 'alta' : score >= 60 ? 'media' : 'bassa', reasons: s.reasons, warnings: Array.from(new Set(warnings)) }
}
