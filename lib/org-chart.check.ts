/* §521 — le regole del grafico dell'organigramma. Esegui: npx tsx lib/org-chart.check.ts */
import { GAP_X, NODO_W, RIGA_H, antenati, collegamenti, disponi, faCiclo, posizioni, type NodoOrg } from './org-chart'

let fail = 0
const is = (label: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want)
  if (!ok) fail++
  console.log(`${ok ? 'OK ' : 'NO '} ${label.padEnd(58)} ${JSON.stringify(got)}${ok ? '' : `  atteso ${JSON.stringify(want)}`}`)
}
const n = (id: string, parent_id: string | null = null, position = 0, extra: Partial<NodoOrg> = {}): NodoOrg => ({ id, parent_id, position, ...extra })
const albero = [n('ceo'), n('a', 'ceo', 0), n('b', 'ceo', 1), n('a1', 'a', 0), n('a2', 'a', 1)]
const p = disponi(albero)
is('la radice sta in alto', p.get('ceo')!.y < p.get('a')!.y, true)
is('un livello sotto, una riga sotto', p.get('a')!.y - p.get('ceo')!.y, RIGA_H)
is('foglie affiancate senza sovrapporsi', p.get('a2')!.x - p.get('a1')!.x, NODO_W + GAP_X)
is('il padre sta al centro dei figli', p.get('a')!.x, (p.get('a1')!.x + p.get('a2')!.x) / 2)
is('antenati dal padre alla radice', antenati(albero, 'a1'), ['a', 'ceo'])
is('collegare un nodo a un suo discendente fa un ciclo', [faCiclo(albero, 'ceo', 'a1'), faCiclo(albero, 'a', 'a'), faCiclo(albero, 'b', 'a')], [true, true, false])
is('un ciclo non fa sparire nessuno', disponi([n('x', 'y'), n('y', 'x')]).size, 2)
is('un padre che non esiste rende il nodo una radice', disponi([n('o', 'fantasma')]).get('o')!.y, p.get('ceo')!.y)
is('la posizione scelta vince su quella automatica', posizioni([n('s', null, 0, { pos_x: 500, pos_y: 700 })]).get('s'), { x: 500, y: 700 })
is('collegamenti solo fra nodi che esistono', collegamenti([n('r'), n('f', 'r'), n('o', 'fantasma')]), [{ da: 'r', a: 'f' }])
console.log(fail ? `\n${fail} controlli falliti` : '\nTutti i controlli passano')
if (fail) process.exit(1)
