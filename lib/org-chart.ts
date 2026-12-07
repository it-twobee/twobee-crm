/**
 * §521 — l'organigramma come grafico: ogni unità è un nodo, `parent_id` dice da
 * chi dipende. Qui stanno le regole pure — disposizione automatica, discendenti,
 * cicli — così il disegno e le azioni dicono la stessa cosa.
 *
 * Gate: `npx tsx lib/org-chart.check.ts`.
 */
export type NodoOrg = { id: string; parent_id?: string | null; pos_x?: number | null; pos_y?: number | null; position?: number }

export const NODO_W = 272
export const GAP_X = 40
export const RIGA_H = 400
const MARGINE = 24

const figli = (nodi: NodoOrg[], id: string | null) =>
  nodi.filter(n => (n.parent_id ?? null) === id).sort((a, b) => (a.position ?? 0) - (b.position ?? 0))

/** chi sta sopra: dal padre fino alla radice. Un ciclo (che non dovrebbe esistere) si ferma */
export function antenati(nodi: NodoOrg[], id: string): string[] {
  const per = new Map(nodi.map(n => [n.id, n]))
  const out: string[] = []
  let cur = per.get(id)?.parent_id ?? null
  while (cur && !out.includes(cur) && cur !== id) { out.push(cur); cur = per.get(cur)?.parent_id ?? null }
  return out
}

/** collegare `id` sotto `padre` farebbe girare il grafico su sé stesso? */
export const faCiclo = (nodi: NodoOrg[], id: string, padre: string | null): boolean =>
  !!padre && (padre === id || antenati(nodi, padre).includes(id))

/** la disposizione automatica ad albero: i figli sotto il padre, il padre al centro */
export function disponi(nodi: NodoOrg[]): Map<string, { x: number; y: number }> {
  const ids = new Set(nodi.map(n => n.id))
  // un padre che non c'è più, o un ciclo, rende il nodo una radice: non sparisce
  const radici = nodi.filter(n => !n.parent_id || !ids.has(n.parent_id) || faCiclo(nodi, n.id, n.parent_id))
  const visti = new Set<string>()
  const out = new Map<string, { x: number; y: number }>()
  let colonna = 0
  const metti = (n: NodoOrg, livello: number): number => {
    visti.add(n.id)
    const k = figli(nodi, n.id).filter(c => !visti.has(c.id) && !radici.includes(c))
    let x: number
    if (!k.length) { x = colonna * (NODO_W + GAP_X); colonna++ }
    else { const xs = k.map(c => metti(c, livello + 1)); x = (xs[0] + xs[xs.length - 1]) / 2 }
    out.set(n.id, { x: MARGINE + x, y: MARGINE + livello * RIGA_H })
    return x
  }
  radici.sort((a, b) => (a.position ?? 0) - (b.position ?? 0)).forEach(r => { if (!visti.has(r.id)) metti(r, 0) })
  return out
}

/** dove sta ogni nodo: la posizione scelta da chi l'ha spostato, altrimenti quella automatica */
export function posizioni(nodi: NodoOrg[]): Map<string, { x: number; y: number }> {
  const auto = disponi(nodi)
  const out = new Map<string, { x: number; y: number }>()
  for (const n of nodi) {
    out.set(n.id, n.pos_x != null && n.pos_y != null ? { x: n.pos_x, y: n.pos_y } : auto.get(n.id) ?? { x: MARGINE, y: MARGINE })
  }
  return out
}

export const collegamenti = (nodi: NodoOrg[]) =>
  nodi.filter(n => n.parent_id && nodi.some(p => p.id === n.parent_id)).map(n => ({ da: n.parent_id!, a: n.id }))
