import { azioniRisorse } from './lab-risorse-azioni'
import type { F24Vista } from './lab-f24-vista'
import { ivaRiepilogo } from './lab-iva-riepilogo'
let fail = 0
const is = (n: string, got: unknown, want: unknown) => { if (JSON.stringify(got) !== JSON.stringify(want)) { fail++; console.error('✗', n, got, want) } }
const f = (x: Partial<F24Vista>): F24Vista => ({ id: 'f', scadenza: '2026-12-16', totale: 900, stato: 'da_pagare', spiegazione: '', copre: [{ kind: 'inps', titolo: 'Contributi INPS', spiega: '', importo: 900, segno: 1, mensilita: [] }], mensilita: [], quotaBanca: null, mancaProva: 900, pagatoVia: null, puoiConfermareCrediti: true, giorni: 7, ...x })
const iva = ivaRiepilogo([], '2026-12-09')
const a = azioniRisorse({ f24: [f({ id: 'a', stato: 'scaduto', scadenza: '2026-11-16', giorni: -23 }), f({ id: 'b' })], iva: { ...iva, scadutaDaVersare: 1200 }, senzaCedolino: ['Anna', 'Luca', 'Sara', 'Gigi'], mese: '2026-12-01' })
is('ordine di urgenza', a.map(x => x.tono), ['errore', 'errore', 'attenzione', 'neutro'])
is('cedolini: tre nomi e «altri»', a[2].titolo, 'Cedolino mancante: Anna, Luca, Sara e altri 1')
is('prossimo F24 con link al modello', a[3].href, '/economics/risorse?f24=b')
is('niente da fare = nessuna azione', azioniRisorse({ f24: [f({ stato: 'pagato_banca' })], iva, senzaCedolino: [], mese: '2026-12-01' }), [])
if (fail) { console.error(`${fail} falliti`); process.exit(1) }
console.log('Tutti i controlli passano.')
