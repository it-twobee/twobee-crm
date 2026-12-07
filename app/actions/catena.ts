'use server'

import { revalidatePath } from 'next/cache'
import { requireEconomicsAdmin } from '@/lib/economics-guard'
import { requireLabAdmin } from '@/lib/lab-guard'
import { romeToday } from '@/lib/lab-bank'
import { createActorClient } from '@/lib/supabase/admin'
import { loadChainSources, lineInvoiceProposals } from '@/lib/client-chain-load'

/**
 * Aggancia alle righe ricavo le fatture emesse che tornano **esattamente** (stesso cliente,
 * imponibile = somma delle righe, una sola soluzione). Si ricalcola qui: dal browser non arriva
 * nessuna coppia. Il pulsante è la conferma della persona (§211); le ambigue restano a mano.
 */
export async function allineaFattureRighe(): Promise<{ agganciate: number; righe: number; ambigue: number; senzaRiga: number }> {
  await requireLabAdmin()
  const uid = await requireEconomicsAdmin()
  const src = await loadChainSources(romeToday())
  if (!src.ok) throw new Error(src.message)
  const p = lineInvoiceProposals(src)
  const db = createActorClient(uid)
  let righe = 0, agganciate = 0
  for (const pair of p.pairs) {
    const { data, error } = await db.from('pl_revenue_lines').update({ invoice_id: pair.invoiceId }).in('id', pair.lineIds).is('invoice_id', null).select('id')
    if (error) throw new Error(error.message)
    if (data?.length) { righe += data.length; agganciate++ }
  }
  revalidatePath('/economics/catena'); revalidatePath('/economics/fatturazione'); revalidatePath('/clienti')
  return { agganciate, righe, ambigue: p.ambiguous.length, senzaRiga: p.unmatchedInvoices.length }
}

type Db = ReturnType<typeof createActorClient>

async function attach(db: Db, invoiceId: string, lineIds: string[]) {
  const { data, error } = await db.from('pl_revenue_lines').update({ invoice_id: invoiceId }).in('id', lineIds).is('invoice_id', null).select('id')
  if (error) throw new Error(error.message)
  return data?.length ?? 0
}

/** Conferma le proposte «dalla riga più vecchia» per le fatture indicate. Si ricalcola sul server. */
export async function confermaSuggerite(invoiceIds: string[]): Promise<{ agganciate: number; righe: number }> {
  await requireLabAdmin()
  const uid = await requireEconomicsAdmin()
  if (!Array.isArray(invoiceIds) || !invoiceIds.length || invoiceIds.length > 100) throw new Error('Scegli da 1 a 100 fatture')
  const src = await loadChainSources(romeToday())
  if (!src.ok) throw new Error(src.message)
  const p = lineInvoiceProposals(src), db = createActorClient(uid)
  let righe = 0, agganciate = 0
  for (const id of invoiceIds) {
    const ids = p.suggested.get(id) ?? p.pairs.find(x => x.invoiceId === id)?.lineIds
    if (!ids?.length) continue
    const n = await attach(db, id, ids)
    if (n) { righe += n; agganciate++ }
  }
  revalidatePath('/economics/catena'); revalidatePath('/clienti')
  return { agganciate, righe }
}

/** Una fattura, le righe scelte da una persona. Stesso cliente, righe libere; l'importo che non torna si collega solo se lo si dice. */
export async function collegaFatturaRighe(invoiceId: string, lineIds: string[], forza = false): Promise<{ righe: number; differenza: number }> {
  await requireLabAdmin()
  const uid = await requireEconomicsAdmin()
  if (!/^[0-9a-f-]{36}$/i.test(invoiceId) || !Array.isArray(lineIds) || !lineIds.length || lineIds.length > 40 || lineIds.some(l => !/^[0-9a-f-]{36}$/i.test(l))) throw new Error('Scelta non valida')
  const db = createActorClient(uid)
  const [{ data: inv }, { data: lines }] = await Promise.all([
    db.from('invoices').select('id, client_id, taxable, direction, sign').eq('id', invoiceId).maybeSingle(),
    db.from('pl_revenue_lines').select('id, client_id, amount_net, invoice_id').in('id', lineIds),
  ])
  if (!inv || inv.direction !== 'emessa') throw new Error('Fattura emessa non trovata')
  if (!lines || lines.length !== lineIds.length) throw new Error('Una riga non esiste più')
  if (lines.some(l => l.invoice_id)) throw new Error('Una riga è già agganciata a una fattura: ricarica la pagina')
  if (lines.some(l => l.client_id !== inv.client_id)) throw new Error('Le righe devono essere dello stesso cliente della fattura')
  const somma = lines.reduce((t, l) => t + Number(l.amount_net ?? 0), 0)
  const differenza = Math.round((somma - Number(inv.taxable)) * 100) / 100
  if (Math.abs(differenza) > 0.009 && !forza) throw new Error(`Le righe fanno ${somma.toFixed(2)} €, la fattura ${Number(inv.taxable).toFixed(2)} €: conferma per collegarle comunque`)
  const righe = await attach(db, invoiceId, lineIds)
  revalidatePath('/economics/catena'); revalidatePath('/economics/fatturazione'); revalidatePath('/clienti')
  return { righe, differenza }
}
