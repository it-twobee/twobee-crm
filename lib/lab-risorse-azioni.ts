import type { F24Vista } from '@/lib/lab-f24-vista'
import type { IvaRiepilogo } from '@/lib/lab-iva-riepilogo'

/**
 * §577 — «Che cosa devo fare adesso?»: le cose aperte di Risorse & tasse, in ordine di urgenza, scritte per chi non è del mestiere.
 * Pura: legge F24 e IVA già calcolati. Nessuna azione senza un motivo che si legge in una riga.
 */
const eur = (n: number) => `${n.toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`
export type Azione = { tono: 'errore' | 'attenzione' | 'neutro'; titolo: string; testo: string; href: string; cta: string }

export function azioniRisorse(i: { f24: F24Vista[]; iva: IvaRiepilogo; senzaCedolino: string[]; mese: string }): Azione[] {
  const out: Azione[] = []
  const scaduti = i.f24.filter(f => f.stato === 'scaduto')
  if (scaduti.length) out.push({ tono: 'errore', titolo: `${scaduti.length === 1 ? '1 F24 scaduto' : `${scaduti.length} F24 scaduti`} e non pagati`, cta: 'Vedi gli F24 scaduti',
    testo: `Sono ${eur(scaduti.reduce((n, f) => n + (f.totale ?? 0), 0))} da versare: ogni giorno di ritardo aggiunge sanzioni e interessi. Se in realtà li hai pagati con i crediti d’imposta, confermalo nella scheda del modello.`, href: '/economics/risorse?vista=versamenti&stato=da_pagare' })
  if (i.iva.scadutaDaVersare > 0) out.push({ tono: 'errore', titolo: 'IVA scaduta da versare', cta: 'Apri l’IVA',
    testo: `${eur(i.iva.scadutaDaVersare)} di IVA di trimestri già chiusi non risultano versati. Controlla se è stata pagata con un F24 che non è ancora nel tool.`, href: '/economics/iva' })
  const senzaProva = i.f24.filter(f => f.stato === 'data_senza_prova' || f.stato === 'parziale_banca')
  if (senzaProva.length) out.push({ tono: 'attenzione', titolo: `${senzaProva.length === 1 ? '1 F24 segnato pagato' : `${senzaProva.length} F24 segnati pagati`} senza prova`, cta: 'Controlla gli F24',
    testo: 'Nel registro c’è una data di pagamento, ma nessun movimento di banca lo conferma. Raccordalo in banca, oppure confermalo con i crediti se è così che l’hai pagato.', href: '/economics/risorse?vista=versamenti' })
  if (i.senzaCedolino.length) out.push({ tono: 'attenzione', titolo: `Cedolino mancante: ${i.senzaCedolino.slice(0, 3).join(', ')}${i.senzaCedolino.length > 3 ? ` e altri ${i.senzaCedolino.length - 3}` : ''}`, cta: 'Carica i documenti',
    testo: 'Senza il cedolino del mese il costo di quella persona resta «n/d»: non è zero, è che non lo sappiamo.', href: '/economics/carica' })
  const prossimo = i.f24.filter(f => f.stato === 'da_pagare').sort((a, b) => a.scadenza.localeCompare(b.scadenza))[0]
  if (prossimo) out.push({ tono: 'neutro', titolo: `Prossimo F24: ${prossimo.scadenza}`, cta: 'Apri il modello',
    testo: `${prossimo.totale != null ? eur(prossimo.totale) : 'Importo n/d'}${prossimo.giorni >= 0 ? `, tra ${prossimo.giorni} giorni` : ''}. ${prossimo.copre.filter(c => c.segno === 1).map(c => c.titolo).join(' + ')}.`, href: `/economics/risorse?f24=${encodeURIComponent(prossimo.id)}` })
  if (i.iva.prossima) out.push({ tono: 'neutro', titolo: `Prossima IVA: ${i.iva.prossima.scadenza}`, cta: 'Apri l’IVA',
    testo: `${i.iva.prossima.label}: ${eur(i.iva.prossima.importo)}${i.iva.prossima.stato === 'in_corso' ? ' (stima, il trimestre non è chiuso)' : ''}.`, href: '/economics/iva' })
  return out
}
