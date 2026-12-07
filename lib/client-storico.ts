/**
 * §519 — lo storico del fatturato di un cliente, letto da dove i soldi sono
 * davvero passati: le **fatture emesse** (competenza, con gli storni) e la data
 * di **incasso** che viene dal movimento agganciato in banca. Il conto
 * economico dice quanto *dovevamo* fatturare; qui si legge quanto è successo.
 *
 * Un errore si segnala solo dove **manca il riscontro**: competenza senza
 * fattura, fattura scaduta senza incasso in banca. Dove tutto torna non si dice
 * niente. Senza fatture in archivio non si inventa uno storico: si dichiara che
 * la fonte è un'altra.
 *
 * Gate: `npx tsx lib/client-storico.check.ts`.
 */
import { billingSeries, isOpen, managed, monthOf, signedTotal, type Invoice } from './invoices'
import type { ClientMonth } from './client-economics'

const r2 = (n: number) => Math.round(n * 100) / 100
const giorni = (da: string, a: string) =>
  Math.round((new Date(`${a}T00:00:00Z`).getTime() - new Date(`${da}T00:00:00Z`).getTime()) / 86_400_000)

/** mese per mese: `amount` è l'emesso netto degli storni, `paid` l'incassato */
export function storicoDaFatture(invoices: Invoice[], today: string): ClientMonth[] {
  return billingSeries(invoices, today)
    .filter(p => !p.future && p.count > 0)
    .map(p => ({ month: p.month, amount: p.issued, paid: p.collected }))
}

export type Riscontro = {
  kind: 'senza_fattura' | 'non_incassata'
  month: string
  amount: number
  detail: string
}

export type AccordoIn = { billing: string; status: string; start_date: string | null; end_date: string | null; invoice_every?: number | null }
export type RataIn = { due_month: string; invoiced: boolean; stream_status?: string }

const meseIdx = (m: string) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7)) - 1
const daIdx = (i: number) => `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}-01`

/**
 * I mesi in cui, **secondo gli accordi**, deve uscire una fattura. Un canone
 * fatturato ogni tre mesi la aspetta nel primo mese del ciclo e non negli altri
 * due; un lavoro a corpo la aspetta nel mese di ogni rata. Il lavoro resta
 * mensile: qui si decide solo quando ci si aspetta il documento.
 */
export function mesiFatturaAttesi(accordi: AccordoIn[], rate: RataIn[], today: string): Set<string> {
  const out = new Set<string>()
  const finoA = meseIdx(today) - 1
  for (const a of accordi) {
    if (a.status !== 'attivo' && a.status !== 'concluso') continue
    if (a.billing !== 'recurring' || !a.start_date) continue
    const passo = a.invoice_every && a.invoice_every > 0 ? a.invoice_every : 1
    const inizio = meseIdx(a.start_date)
    const fine = Math.min(finoA, a.end_date ? meseIdx(a.end_date) : finoA)
    for (let m = inizio; m <= fine; m += passo) out.add(daIdx(m))
  }
  for (const r of rate) if (r.due_month && meseIdx(r.due_month) <= finoA) out.add(monthOf(r.due_month))
  return out
}

export function riscontri(invoices: Invoice[], contoEconomico: ClientMonth[], today: string, accordi: AccordoIn[] = [], rate: RataIn[] = []): Riscontro[] {
  const emesse = invoices.filter(i => i.direction === 'emessa')
  if (!emesse.length) return []
  const out: Riscontro[] = []
  const primo = emesse.map(i => monthOf(i.issuedOn)).sort()[0]
  const corrente = monthOf(today)
  const fatturati = new Set(emesse.filter(i => i.sign > 0 && managed(i)).map(i => monthOf(i.issuedOn)))
  /* Con gli accordi si sa **quando** aspettarsi il documento: un canone fatturato
     a trimestre non accusa i due mesi di mezzo. Senza accordi resta la lettura
     per competenza, che è l'unica disponibile. */
  const attesi = accordi.length || rate.length ? mesiFatturaAttesi(accordi, rate, today) : null
  const importoDi = new Map(contoEconomico.map(m => [monthOf(m.month), m.amount]))
  // prima del primo documento in archivio non si sa: non è un errore, è un archivio che comincia dopo
  const candidati = attesi ? Array.from(attesi) : contoEconomico.filter(m => m.amount > 0.005).map(m => monthOf(m.month))
  for (const mese of candidati) {
    if (mese < primo || mese >= corrente || fatturati.has(mese)) continue
    out.push({
      kind: 'senza_fattura', month: mese, amount: r2(importoDi.get(mese) ?? 0),
      detail: attesi ? 'Secondo l’accordo doveva uscire una fattura in questo mese' : 'Competenza nel conto economico, nessuna fattura emessa nel mese',
    })
  }
  for (const i of emesse.filter(isOpen)) {
    if (!i.dueDate || i.dueDate >= today) continue
    out.push({
      kind: 'non_incassata', month: monthOf(i.issuedOn), amount: signedTotal(i),
      detail: `Fattura ${i.number}: scaduta da ${giorni(i.dueDate, today)} giorni, nessun incasso in banca`,
    })
  }
  return out.sort((a, b) => a.month.localeCompare(b.month))
}
