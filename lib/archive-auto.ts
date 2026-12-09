import { parseArchiveInvoice, type ArchiveInvoiceDraft } from '@/lib/archived-invoice'

/**
 * §573 — Acquisizione autonoma dei PDF in archivio: quando si può fare a mano libera e quando no.
 *
 * Un PDF in archivio non è per forza una fattura: ci finiscono preventivi, proforma, richieste di
 * pagamento (il canone RAI) e copie di cortesia di fatture che arrivano dallo SdI. Si acquisisce da
 * soli solo ciò che passa **tutte** le prove qui sotto; il resto resta in archivio con il motivo.
 */

const STRONG_LABEL = /\b(?:numero fattura|invoice number|num\. fattura|numero ricevuta|receipt number|fattura n\.?|fattura numero)\b/i

/** Un documento che sta in archivio ma non è una fattura: il motivo, o null. */
export function notAnInvoice(text: string): string | null {
  const t = text.replace(/\s+/g, ' ').trim()
  const strong = STRONG_LABEL.test(t)
  if (/\bproforma\b/i.test(t.slice(0, 600)) && !/\bfattura\s+(?:n|num)/i.test(t.slice(0, 600))) return 'È una proforma, non una fattura: la fattura vera arriverà dallo SdI.'
  if (/\bpreventivo\b/i.test(t.slice(0, 800)) && !strong) return 'È un preventivo, non una fattura.'
  if (/canone di abbonamento|bollettino (?:di c\/c|postale)/i.test(t.slice(0, 3000)) && !strong) return 'È una richiesta di pagamento (canone/bollettino), non una fattura.'
  if (/\bsollecito di pagamento\b/i.test(t.slice(0, 600)) && !strong) return 'È un sollecito di pagamento, non una fattura.'
  return null
}

const digits = (v: string) => v.replace(/[^0-9]/g, '')
const ZERO_VAT_REASON = /reverse charge|inversione contabile|art(?:icolo|\.)?\s*196|esente|non imponibile|fuori campo|\bN[1-7]\b|0\s?%/i

/** Il fornitore è stabilito in Italia: la sua fattura vera è l'XML dello SdI, il PDF è una copia. */
export const isItalianSupplier = (vatId: string) => /^IT\d{11}$/.test(vatId.replace(/\s+/g, '').toUpperCase())

/**
 * Le prove per acquisire senza che nessuno guardi. Ritorna il motivo del rifiuto, o null.
 * `ownVatId` è la partita IVA TwoBee: ogni altra partita IVA italiana in fondo al documento che non sia
 * quella del fornitore significa che la fattura è intestata a qualcun altro.
 */
export function autoRefusal(draft: ArchiveInvoiceDraft, text: string, ownVatId: string, today = new Date()): string | null {
  const t = text.replace(/\s+/g, ' ')
  if (draft.kind !== 'TD01' && draft.kind !== 'TD04') return 'Tipo documento da decidere a mano (ricevuta occasionale o nota di debito).'
  if (draft.kind === 'TD01' && /\bnota\s+(?:di\s+)?credito\b|\bcredit note\b/i.test(t)) return 'Il testo parla di una nota di credito: controlla il tipo.'
  try { parseArchiveInvoice(draft) } catch (e) { return (e as Error).message }
  if (!draft.supplier.trim() || !draft.number.trim()) return 'Fornitore o numero mancanti.'
  const latest = new Date(today.getTime() + 2 * 86_400_000).toISOString().slice(0, 10)
  if (draft.date > latest || draft.date < '2020-01-01') return `Data del documento (${draft.date}) fuori da ogni ragionevolezza.`
  if (Number(draft.vat) === 0 && Number(draft.net) > 0 && !ZERO_VAT_REASON.test(t)) return 'IVA zero senza nessuna dicitura che la spieghi (inversione contabile, esenzione…).'
  const own = digits(ownVatId).replace(/^IT/, ''), supplier = digits(draft.vatId)
  const labelled = Array.from(t.matchAll(/(?:P\.?\s?IVA|Partita IVA|VAT(?: Reg(?:istration)?\.? No\.?)?|Codice Fiscale|Cod\. Fisc\.)[^0-9A-Za-z]{0,12}(?:IT\s?)?(\d{11})\b/gi), m => m[1])
  const stranger = labelled.find(v => v !== own && v !== supplier.slice(-11))
  if (stranger) return `Nel documento compare la partita IVA ${stranger}, che non è né TwoBee né il fornitore: forse è intestata a un altro soggetto.`
  return null
}
