/**
 * §540 — Cosa dice il documento sul pagamento. Una fattura può portare scritto, nel PDF o nel suo XML,
 * che è già stata pagata (con carta, PayPal, addebito…), a chi e con che riferimento va pagata, entro quando,
 * e quali altre fatture salda. Sono indizi con **citazione**: nessuno cambia da solo lo stato di una fattura,
 * si propongono e li conferma chi guarda. Puro: gira dove arriva il testo.
 *
 * Gate: `npx tsx lib/prove-documento.check.ts`.
 */
export type FontePagamento = 'Carta' | 'PayPal' | 'Stripe' | 'Contanti' | 'Addebito diretto' | 'Bonifico' | 'Compensazione'
export type ProveDocumento = {
  /** il documento dice di essere già pagato: con che fonte, e la frase da cui lo si legge */
  pagata: { fonte: FontePagamento | null; citazione: string } | null
  iban: string[]
  riferimenti: string[]
  scadenza: string | null
  /** altre fatture citate (saldi cumulativi) */
  fattureCitate: string[]
  metodo: string | null
}

const compatta = (s: string) => s.replace(/\s+/g, ' ').trim()
const frase = (testo: string, i: number, len: number) => compatta(testo.slice(Math.max(0, i - 50), Math.min(testo.length, i + len + 70))).slice(0, 220)

const FONTI: [RegExp, FontePagamento][] = [
  [/\bpaypal\b/i, 'PayPal'],
  [/\bstripe\b/i, 'Stripe'],
  [/\b(carta|card|visa|mastercard|master card|amex|american express|maestro|apple pay|google pay)\b/i, 'Carta'],
  [/\bcontanti\b|\bcash\b/i, 'Contanti'],
  [/\b(addebito diretto|direct debit|sepa dd|rid)\b/i, 'Addebito diretto'],
  [/\bcompensazione\b/i, 'Compensazione'],
  [/\bbonifico\b|\bbank transfer\b|\bwire\b/i, 'Bonifico'],
]

/** Frasi che dicono «pagata», e non «da pagare»: l'errore da evitare è proprio quello. */
const PAGATA = /(?<!\bda\s)(?<!\bnon\s)(?<!\bun)\b(pagat[oa]|saldat[oa]|già pagat[oa]|paid in full|amount paid|payment received|payment successful|importo pagato|totale pagato|ricevuta di pagamento|payment receipt|thank you for your payment|grazie per il tuo pagamento)\b/i
const NON_PAGATA = /\b(da pagare|non pagat|unpaid|amount due|balance due|importo dovuto|saldo da pagare|pagamento entro|payable (by|within)|scadenza)\b/i

export function leggiProveTesto(testo: string): ProveDocumento {
  const t = String(testo ?? '').slice(0, 200_000)
  const out: ProveDocumento = { pagata: null, iban: [], riferimenti: [], scadenza: null, fattureCitate: [], metodo: null }

  const m = PAGATA.exec(t)
  if (m) {
    const intorno = frase(t, m.index, m[0].length)
    // «paid» vicino a «amount due: 0» è pagata; «da pagare» nella stessa frase la smentisce
    if (!NON_PAGATA.test(compatta(t.slice(Math.max(0, m.index - 25), m.index + m[0].length + 25))) || /amount due\s*[:€$]?\s*0([.,]0+)?\b|balance due\s*[:€$]?\s*0([.,]0+)?\b/i.test(t)) {
      const fonte = FONTI.find(([re]) => re.test(frase(t, m.index, 120)))?.[1] ?? FONTI.find(([re]) => re.test(t))?.[1] ?? null
      out.pagata = { fonte, citazione: intorno }
    }
  }

  // un IBAN si scrive a gruppi di quattro, con o senza spazi: si cerca nel testo com'è e poi si compatta
  const ibans = Array.from(t.matchAll(/\b[A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]{4}){2,7}(?:[ ]?[A-Z0-9]{1,4})?\b/g)).map(x => x[0].replace(/ /g, ''))
  out.iban = Array.from(new Set(ibans.filter(i => i.length >= 15 && i.length <= 34 && (i.startsWith('IT') ? i.length === 27 : true) && /\d{6}/.test(i)))).slice(0, 5)

  const rif = Array.from(t.matchAll(/(?:causale|riferimento(?: di)? pagamento|rif\.? pagamento|payment reference|reference|cro|trn|rif\. bancario)\s*[:\-]?\s*([A-Z0-9][A-Z0-9\/\-\._ ]{3,38})/gi)).map(x => compatta(x[1]).replace(/[ .\-]+$/, ''))
  out.riferimenti = Array.from(new Set(rif.filter(r => /\d/.test(r)))).slice(0, 5)

  const sc = /(?:scadenza|data scadenza|due date|pagamento entro(?: il)?|payable by|da pagare entro(?: il)?)\s*[:\-]?\s*(\d{4}-\d{2}-\d{2}|\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4})/i.exec(t)
  if (sc) {
    const v = sc[1]
    if (/^\d{4}-/.test(v)) out.scadenza = v
    else { const [d, mo, y] = v.split(/[\/\-.]/); out.scadenza = `${y.length === 2 ? `20${y}` : y}-${mo.padStart(2, '0')}-${d.padStart(2, '0')}` }
  }

  const citate = Array.from(t.matchAll(/(?:saldo|pagamento|a saldo di|relativo a|per le)?\s*fatture?\s*(?:n\.?|nr\.?|no\.?|numeri)\s*([A-Z0-9][A-Z0-9\/\-]{1,18}(?:\s*(?:,|;|e|and|\+)\s*[A-Z0-9][A-Z0-9\/\-]{1,18}){0,12})/gi))
  out.fattureCitate = Array.from(new Set(citate.flatMap(x => x[1].split(/\s*(?:,|;|\be\b|\band\b|\+)\s*/i).map(s => s.trim()).filter(s => /\d/.test(s))))).slice(0, 20)

  const metodo = FONTI.find(([re]) => re.test(t))
  out.metodo = metodo ? metodo[1] : null
  return out
}

/** Dal tracciato SDI: il codice «modalità di pagamento» dice già molto (MP08 = carta di pagamento). */
const MP: Record<string, FontePagamento> = { MP01: 'Contanti', MP02: 'Bonifico', MP05: 'Bonifico', MP08: 'Carta', MP12: 'Addebito diretto', MP19: 'Addebito diretto', MP20: 'Addebito diretto', MP21: 'Addebito diretto', MP22: 'Compensazione', MP23: 'Compensazione' }
export function leggiProveXml(p: { paymentMethod: string | null; paymentTerms: string | null; dueDate: string | null; installments: { dueDate: string | null; method: string | null; iban: string | null }[] }): ProveDocumento {
  const code = (p.paymentMethod ?? p.installments.find(i => i.method)?.method ?? '').toUpperCase().slice(0, 4)
  const fonte = MP[code] ?? null
  const iban = Array.from(new Set(p.installments.map(i => (i.iban ?? '').replace(/\s+/g, '')).filter(Boolean)))
  return {
    // l'XML non dice «è pagata»: dice come si paga. Solo carta e contanti, di norma, sono già saldati al momento dell'emissione
    pagata: fonte === 'Carta' || fonte === 'Contanti' ? { fonte, citazione: `Modalità di pagamento ${code} (${fonte})` } : null,
    iban, riferimenti: [], scadenza: p.dueDate ?? p.installments.find(i => i.dueDate)?.dueDate ?? null, fattureCitate: [], metodo: fonte,
  }
}

/** Unisce le prove di più fonti dello stesso documento: la prima citazione utile resta quella mostrata. */
export function unisciProve(list: ProveDocumento[]): ProveDocumento {
  const uniq = <T,>(xs: T[]) => Array.from(new Set(xs))
  return {
    pagata: list.find(p => p.pagata)?.pagata ?? null,
    iban: uniq(list.flatMap(p => p.iban)).slice(0, 5), riferimenti: uniq(list.flatMap(p => p.riferimenti)).slice(0, 5),
    scadenza: list.find(p => p.scadenza)?.scadenza ?? null, fattureCitate: uniq(list.flatMap(p => p.fattureCitate)).slice(0, 20),
    metodo: list.find(p => p.metodo)?.metodo ?? null,
  }
}
