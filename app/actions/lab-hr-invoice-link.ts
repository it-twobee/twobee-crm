'use server'

import { revalidatePath } from 'next/cache'
import { requireEconomicsAdmin } from '@/lib/economics-guard'
import { requireLabAdmin } from '@/lib/lab-guard'
import { createAdminClient, createActorClient } from '@/lib/supabase/admin'
import { CONTRACTS } from '@/lib/payroll'

/**
 * §579 — Una fattura ricevuta da un professionista che non è ancora nel riepilogo risorse (`hr_invoices`).
 * La riga **copia** la fattura canonica (numero, data, imponibile, IVA, ritenuta, totale) e vi si aggancia con
 * `invoice_id`: nessun importo si digita. Mese = mese della fattura, come tutte le righe già presenti. Il pagamento
 * non si inventa: parte «da pagare», e lo stato vero lo dice la banca.
 */
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const key = (s: unknown) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(Boolean).sort().join(' ')
type Esito = { ok: true; created: boolean } | { ok: false; message: string }

export async function aggiungiFatturaAlRiepilogo(invoiceId: string): Promise<Esito> {
  try {
    await requireLabAdmin()
    const actor = await requireEconomicsAdmin()
    if (!uuid.test(invoiceId)) throw Error('Fattura non valida.')
    const db = createAdminClient()
    const [inv, people, linked] = await Promise.all([
      db.from('invoices').select('id,direction,sign,excluded_reason,number,issued_on,counterparty_name,taxable,vat_amount,total,withholding,pdf_path,currency').eq('id', invoiceId).maybeSingle(),
      db.from('hr_people').select('id,full_name,contract_kind'),
      db.from('hr_invoices').select('id,person_id,invoice_number,invoice_id').or(`invoice_id.eq.${invoiceId}`),
    ])
    if (inv.error || people.error || linked.error) throw Error('Dati non leggibili. Riprova.')
    const f = inv.data as Record<string, unknown> | null
    if (!f) throw Error('Fattura non trovata.')
    if (f.direction !== 'ricevuta' || Number(f.sign) !== 1 || f.excluded_reason || (f.currency && f.currency !== 'EUR')) throw Error('Solo le fatture ricevute in euro, non escluse né note di credito, vanno nel riepilogo.')
    if ((linked.data ?? []).length) throw Error('Questa fattura è già nel riepilogo risorse.')
    const candidates = (people.data ?? []).filter(p => CONTRACTS.find(c => c.kind === p.contract_kind)?.employment === 'autonomo' && key(p.full_name) === key(f.counterparty_name))
    if (candidates.length !== 1) throw Error(candidates.length ? 'Più risorse con lo stesso nome: collega la fattura a mano.' : 'Nessuna risorsa professionista con questo nome: la fattura non si aggancia da sola.')
    const person = candidates[0]
    const issued = String(f.issued_on).slice(0, 10), total = Number(f.total), withholding = Number(f.withholding ?? 0)
    const row = {
      invoice_id: invoiceId, invoice_number: String(f.number), invoice_date: issued,
      taxable: Number(f.taxable), pension_fund: 0, vat: Number(f.vat_amount), vat_deductible: true, withholding,
      total_invoice: total, amount_to_pay: Math.round((total - withholding) * 100) / 100, has_document: !!f.pdf_path,
    }
    const actorDb = createActorClient(actor)
    // una riga dello stesso numero già scritta a mano, senza aggancio: si aggancia, non si duplica
    const { data: same } = await db.from('hr_invoices').select('id').eq('person_id', person.id).eq('invoice_number', String(f.number)).is('invoice_id', null).maybeSingle()
    const { error } = same
      ? await actorDb.from('hr_invoices').update(row).eq('id', same.id)
      : await actorDb.from('hr_invoices').insert({ person_id: person.id, month: `${issued.slice(0, 7)}-01`, ...row })
    if (error) throw Error(error.code === '23505' ? 'Esiste già una riga per questo mese e questo numero. Ricarica la pagina.' : 'Salvataggio non riuscito. Riprova.')
    for (const p of ['/economics/risorse', '/economics/fatturazione', '/economics/conto-economico']) revalidatePath(p)
    return { ok: true, created: !same }
  } catch (e) { return { ok: false, message: e instanceof Error ? e.message : 'Operazione non riuscita.' } }
}
