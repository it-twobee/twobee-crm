/**
 * §532 — tre grandezze diverse, mai sommate: ciò che è **contrattualizzato** (gli
 * accordi e le loro scadenze), ciò che è **fatturato** (fatture e note di
 * credito) e ciò che è **incassato** (le fatture con la data di pagamento, cioè
 * il movimento riconciliato in banca). Una fattura e il suo bonifico sono due
 * evidenze dello stesso rapporto: non sono due ricavi.
 *
 * Il confronto ha senso solo dove l'archivio delle fatture arriva: prima del
 * primo documento «da fatturare» non si calcola, perché sarebbe tutto lo storico
 * prima che l'archivio cominciasse. Senza fatture, fatturato e incassato sono
 * **n/d** — non zero.
 *
 * Gate: `npx tsx lib/client-grandezze.check.ts`.
 */
import { linesForMonth, type Coverage, type Installment, type RevenueStream } from './revenue'
import { billingSeries, managed, monthOf, type Invoice } from './invoices'

const r2 = (n: number) => Math.round(n * 100) / 100
const idx = (m: string) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7)) - 1
const daIdx = (i: number) => `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}-01`

export type MeseGrandezze = {
  month: string; contrattualizzato: number; fatturato: number | null; incassato: number | null
  /** quanto manca ancora al contratto in questo mese **dopo** i recuperi dei mesi seguenti; 0 = in pari o compensato */
  mancante: number
  /** il mese era sotto il contratto, ma una fattura successiva ha recuperato la differenza */
  recuperato: boolean
}
export type Grandezze = {
  mesi: MeseGrandezze[]
  /** da quando l'archivio delle fatture copre il cliente; `null` = nessuna fattura */
  archivioDa: string | null
  totali: { contrattualizzato: number; fatturato: number | null; incassato: number | null }
  /** contrattualizzato maturato e non ancora fatturato, dal primo documento in poi */
  daFatturare: number | null
  /** fatturato e non ancora incassato, dal primo documento in poi */
  daIncassare: number | null
  /** fatture chiuse senza un movimento in banca (cessione crediti d'imposta, compensazione…): pagate, ma non incassate in banca */
  fuoriBanca: { importo: number; fatture: number; fonti: string[] }
}

/**
 * `incassoDi`: la data di incasso per fattura, quando la fonte è il raccordo in banca e
 * non il campo `paid_on` (che può restare vuoto su una fattura che il raccordo dà per incassata).
 */
export function grandezzeCliente(streams: RevenueStream[], installments: Installment[], invoices: Invoice[], today: string, coverage?: Coverage, incassoDi?: Map<string, string>, fuoriBanca?: Map<string, string>): Grandezze {
  const venduti = streams.filter(s => s.status === 'attivo' || s.status === 'concluso')
  const ids = new Set(venduti.map(s => s.id))
  const rate = installments.filter(i => ids.has(i.stream_id))
  const emesse = invoices.filter(i => i.direction === 'emessa' && i.sign > 0 && managed(i))
  const corrente = monthOf(today)

  const inizi = [
    ...venduti.filter(s => s.start_date).map(s => monthOf(s.start_date!)),
    ...rate.map(r => monthOf(r.due_month)),
    ...emesse.map(i => monthOf(i.issuedOn)),
  ].filter(m => m <= corrente).sort()
  if (!inizi.length) return { mesi: [], archivioDa: null, totali: { contrattualizzato: 0, fatturato: null, incassato: null }, daFatturare: null, daIncassare: null, fuoriBanca: { importo: 0, fatture: 0, fonti: [] } }

  const archivioDa = invoices.some(i => i.direction === 'emessa') ? invoices.filter(i => i.direction === 'emessa').map(i => monthOf(i.issuedOn)).sort()[0] : null
  const emesso = new Map(billingSeries(invoices, today).filter(p => !p.future).map(p => [p.month, p.issued]))
  const incassi = new Map<string, number>()
  for (const i of emesse) {
    if (fuoriBanca?.has(i.id) && !incassoDi?.has(i.id)) continue // chiusa fuori banca: non è un incasso in banca, anche se ha una data
    const quando = incassoDi?.get(i.id) ?? i.paidOn
    if (quando) incassi.set(monthOf(quando), r2((incassi.get(monthOf(quando)) ?? 0) + i.taxable))
  }

  const chiuse = emesse.filter(i => fuoriBanca?.has(i.id) && !incassoDi?.has(i.id))
  const fuori = { importo: r2(chiuse.reduce((t, i) => t + i.taxable, 0)), fatture: chiuse.length, fonti: Array.from(new Set(chiuse.map(i => fuoriBanca!.get(i.id)!).filter(Boolean))) }
  const mesi: MeseGrandezze[] = []
  for (let m = idx(inizi[0]); m <= idx(corrente); m++) {
    const key = daIdx(m)
    const contratt = r2(linesForMonth(venduti, rate, key, coverage).reduce((t, l) => t + l.amount_net, 0))
    mesi.push({
      month: key, contrattualizzato: contratt,
      fatturato: archivioDa ? r2(emesso.get(key) ?? 0) : null,
      incassato: archivioDa ? r2(incassi.get(key) ?? 0) : null,
      mancante: 0, recuperato: false,
    })
  }
  /* Un mese sotto il contratto non è un errore se un mese dopo la fattura recupera la differenza
     (es. due quote di canone in una fattura): i recuperi pagano per primi i mesi più vecchi. */
  if (archivioDa) {
    const debiti: { m: MeseGrandezze; resto: number }[] = []
    for (const m of mesi.filter(x => x.month >= archivioDa)) {
      const diff = r2((m.fatturato ?? 0) - m.contrattualizzato)
      if (diff < -0.5) debiti.push({ m, resto: -diff })
      else {
        let extra = diff
        for (const d of debiti) { if (extra <= 0) break; const quanto = Math.min(d.resto, extra); d.resto = r2(d.resto - quanto); extra = r2(extra - quanto) }
      }
    }
    for (const d of debiti) { d.m.mancante = d.resto > 0.5 ? d.resto : 0; d.m.recuperato = d.resto <= 0.5 }
  }
  const somma = (f: (m: MeseGrandezze) => number | null, da?: string) => r2(mesi.filter(m => !da || m.month >= da).reduce((t, m) => t + (f(m) ?? 0), 0))
  const dalloArchivio = archivioDa ?? undefined
  return {
    mesi, archivioDa,
    totali: {
      contrattualizzato: somma(m => m.contrattualizzato),
      fatturato: archivioDa ? somma(m => m.fatturato) : null,
      incassato: archivioDa ? somma(m => m.incassato) : null,
    },
    daFatturare: archivioDa ? Math.max(0, r2(somma(m => m.contrattualizzato, dalloArchivio) - somma(m => m.fatturato, dalloArchivio))) : null,
    daIncassare: archivioDa ? Math.max(0, r2(somma(m => m.fatturato, dalloArchivio) - somma(m => m.incassato, dalloArchivio) - fuori.importo)) : null,
    fuoriBanca: fuori,
  }
}
