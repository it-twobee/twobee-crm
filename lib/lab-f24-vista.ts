import { resourceF24, type ResourceRow, type ResourceTx } from '@/lib/lab-resources'
import { monthLabel } from '@/lib/pl'

/**
 * §577 — Un F24 spiegato a chi non è del mestiere: che cosa è, che cosa copre, per quale mensilità, chi l'ha pagato.
 *
 * «Pagato» ha tre prove diverse e non si mescolano: un movimento di banca raccordato, i crediti d'imposta
 * (confermati a mano: in banca non esce nulla), oppure solo la data scritta nel registro, che da sola non prova niente.
 */
const cents = (n: number) => Math.round(n * 100)
const r2 = (n: number) => Math.round(n * 100) / 100

export type F24Stato = 'pagato_banca' | 'pagato_crediti' | 'parziale_banca' | 'data_senza_prova' | 'scaduto' | 'da_pagare' | 'da_controllare'
export const F24_STATI: Record<F24Stato, { label: string; tono: 'ok' | 'attenzione' | 'errore' | 'neutro' }> = {
  pagato_banca: { label: 'Pagato dalla banca', tono: 'ok' },
  pagato_crediti: { label: 'Pagato con i crediti d’imposta', tono: 'ok' },
  parziale_banca: { label: 'Pagato in parte dalla banca', tono: 'attenzione' },
  data_senza_prova: { label: 'Segnato pagato, ma manca la prova', tono: 'attenzione' },
  scaduto: { label: 'Scaduto e non pagato', tono: 'errore' },
  da_pagare: { label: 'Da pagare', tono: 'neutro' },
  da_controllare: { label: 'Da controllare', tono: 'attenzione' },
}

/** Il nome che si capisce: non «1001», ma che cosa si sta pagando. */
export const COPRE: Record<string, { titolo: string; spiega: string }> = {
  ritenute: { titolo: 'Ritenute IRPEF', spiega: 'L’imposta sullo stipendio che l’azienda trattiene ai dipendenti e versa allo Stato al loro posto.' },
  inps: { titolo: 'Contributi INPS', spiega: 'Contributi previdenziali: la quota dei dipendenti più quella a carico dell’azienda.' },
  inail: { titolo: 'INAIL', spiega: 'Assicurazione obbligatoria contro gli infortuni sul lavoro.' },
  iva: { titolo: 'IVA', spiega: 'L’IVA incassata sulle vendite meno quella pagata sugli acquisti, per il trimestre indicato.' },
  credito: { titolo: 'Credito a compensazione', spiega: 'Un credito che riduce il totale da versare: si sottrae, non si paga.' },
  altro: { titolo: 'Altri tributi', spiega: 'Tributi che non rientrano nelle categorie sopra: controllali sul modello.' },
}

export type CopreVoce = { kind: string; titolo: string; spiega: string; importo: number; segno: 1 | -1; mensilita: string[] }
export type F24Vista = {
  id: string; scadenza: string; totale: number | null
  stato: F24Stato; spiegazione: string
  copre: CopreVoce[]; mensilita: string[]
  quotaBanca: number | null; mancaProva: number | null
  pagatoVia: 'banca' | 'crediti' | null
  /** si può confermare con i crediti solo se nessuna banca l'ha raccordato e il totale è noto */
  puoiConfermareCrediti: boolean
  giorni: number
}

const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000)

export function f24Vista(head: ResourceRow, lines: ResourceRow[], allocations: ResourceRow[], txs: ResourceTx[], today: string): F24Vista {
  const r = resourceF24(head, lines, allocations, txs, today)
  const own = lines.filter(l => l.doc_id === head.id)
  const total = head.total == null || head.total === '' || !Number.isFinite(Number(head.total)) ? null : Number(head.total)
  const scadenza = String(head.due_date ?? '').slice(0, 10)
  const copre = new Map<string, CopreVoce>()
  for (const l of own) {
    const kind = String(l.kind), meta = COPRE[kind] ?? COPRE.altro, amount = Number(l.amount)
    if (!Number.isFinite(amount)) continue
    const cur = copre.get(kind) ?? { kind, ...meta, importo: 0, segno: kind === 'credito' ? -1 : 1, mensilita: [] }
    cur.importo = r2(cur.importo + amount)
    const p = l.period ? String(l.period).slice(0, 7) : ''
    if (p && !cur.mensilita.includes(p)) cur.mensilita.push(p)
    copre.set(kind, cur)
  }
  const voci = Array.from(copre.values()).map(v => ({ ...v, mensilita: v.mensilita.sort() }))
  const mensilita = Array.from(new Set(voci.flatMap(v => v.mensilita))).sort()
  const viaCrediti = head.paid_via === 'crediti' && !!head.paid_on
  const moved = r.moved
  const registrato = !!head.paid_on
  let stato: F24Stato, spiegazione: string
  if (total == null || !own.length || !r.checked?.ok) {
    stato = 'da_controllare'; spiegazione = 'Le righe del modello non tornano col totale: correggi o completa il modello prima di fidarti di questi numeri.'
  } else if (viaCrediti) {
    stato = 'pagato_crediti'; spiegazione = `Compensato con i crediti d’imposta il ${String(head.paid_on).slice(0, 10)}: in banca non è uscito nulla.`
  } else if (moved != null && cents(moved) >= cents(total)) {
    stato = 'pagato_banca'; spiegazione = 'Il totale è uscito dal conto ed è raccordato a un movimento di banca.'
  } else if (moved != null && moved > 0) {
    stato = 'parziale_banca'; spiegazione = 'La banca copre solo una parte del totale: il resto non ha ancora un movimento.'
  } else if (registrato) {
    stato = 'data_senza_prova'; spiegazione = 'Nel registro c’è una data di pagamento, ma nessun movimento di banca e nessuna conferma con i crediti.'
  } else if (scadenza && scadenza < today) {
    stato = 'scaduto'; spiegazione = `Scaduto da ${days(scadenza, today)} giorni e senza pagamento registrato.`
  } else {
    stato = 'da_pagare'; spiegazione = scadenza ? `Da pagare entro il ${scadenza}.` : 'Scadenza non indicata.'
  }
  return {
    id: String(head.id), scadenza, totale: total, stato, spiegazione, copre: voci, mensilita,
    quotaBanca: moved, mancaProva: total != null && moved != null ? Math.max(0, r2(total - moved)) : total,
    pagatoVia: stato === 'pagato_crediti' ? 'crediti' : moved != null && moved > 0 ? 'banca' : null,
    puoiConfermareCrediti: total != null && total > 0 && !!r.checked?.ok && !(moved != null && moved > 0) && !viaCrediti,
    giorni: scadenza ? days(today, scadenza) : 0,
  }
}

export const meseIt = (ym: string) => monthLabel(`${ym.slice(0, 7)}-01`)
