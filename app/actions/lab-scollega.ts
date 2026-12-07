'use server'

import { revalidatePath } from 'next/cache'
import { requireEconomicsAdmin } from '@/lib/economics-guard'
import { requireLabAdmin } from '@/lib/lab-guard'
import { createActorClient, createAdminClient } from '@/lib/supabase/admin'
import { annullaAbbinamento } from '@/app/actions/reconcile'
import { deallocate } from '@/app/actions/allocations'
import { unlinkPayslipsFromTx } from '@/app/actions/bank'

/* §543 — Correggere un collegamento sbagliato. Un movimento «non utilizzabile» per il raccordo ha già un
   legame con un'altra parte della contabilità — una riga del conto economico, una quota, una distinta, una
   fattura diretta — e quasi sempre è l'abbinamento a essere sbagliato. Qui si **vede** cosa lo tiene legato
   e si scollega, con lo stesso gesto delle schermate di origine (annulla abbinamento, togli quota, slega
   distinta). Niente si cancella: movimenti, fatture e righe restano; si toglie solo il legame. */

export type RiferimentoLegame = { id: string; kind: 'riga_ricavo' | 'riga_costo' | 'quota' | 'distinta_cedolini' | 'busta_paga' | 'fattura_risorsa' | 'fattura_diretta'; txId: string; movimento: string; titolo: string; dettaglio: string }
const uuid = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)
const eur = (n: number) => new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' }).format(n)

type Tx = { id: string; counterparty: string | null; description: string | null; amount: number; booked_on: string; invoice_id: string | null; revenue_line_id: string | null; cost_line_id: string | null; payslip_id: string | null; hr_invoice_id: string | null }

/** Cosa tiene legato un movimento (o, partendo da una fattura, i movimenti legati a quella fattura). */
export async function leggiRiferimenti(input: { movementId?: string; invoiceId?: string }): Promise<{ ok: true; riferimenti: RiferimentoLegame[] } | { ok: false; errore: string }> {
  try {
    await requireLabAdmin(); await requireEconomicsAdmin()
    const admin = createAdminClient()
    const cols = 'id, counterparty, description, amount, booked_on, invoice_id, revenue_line_id, cost_line_id, payslip_id, hr_invoice_id'
    let txs: Tx[] = [], onlyLines: Set<string> | null = null, invoiceId: string | null = null, hrIds: Set<string> | null = null
    if (input.movementId) {
      if (!uuid(input.movementId)) return { ok: false, errore: 'Movimento non valido.' }
      const { data } = await admin.from('bank_transactions').select(cols).eq('id', input.movementId)
      txs = (data ?? []) as unknown as Tx[]
    } else if (input.invoiceId) {
      if (!uuid(input.invoiceId)) return { ok: false, errore: 'Fattura non valida.' }
      invoiceId = input.invoiceId
      const [rl, cl, hr] = await Promise.all([
        admin.from('pl_revenue_lines').select('id').eq('invoice_id', invoiceId), admin.from('pl_cost_lines').select('id').eq('invoice_id', invoiceId),
        admin.from('hr_invoices').select('id').eq('invoice_id', invoiceId),
      ])
      const lineIds = [...(rl.data ?? []), ...(cl.data ?? [])].map(r => r.id as string)
      onlyLines = new Set(lineIds); hrIds = new Set((hr.data ?? []).map(r => r.id as string))
      const ids = new Set<string>()
      const add = (rows: { tx_id?: string; id?: string }[] | null, key: 'tx_id' | 'id') => (rows ?? []).forEach(r => { const v = r[key]; if (v) ids.add(v) })
      const q = await Promise.all([
        admin.from('bank_transactions').select('id').eq('invoice_id', invoiceId),
        lineIds.length ? admin.from('bank_transactions').select('id').or(`revenue_line_id.in.(${lineIds.join(',')}),cost_line_id.in.(${lineIds.join(',')})`) : Promise.resolve({ data: [] }),
        lineIds.length ? admin.from('payment_allocations').select('tx_id').or(`revenue_line_id.in.(${lineIds.join(',')}),cost_line_id.in.(${lineIds.join(',')})`) : Promise.resolve({ data: [] }),
        lineIds.length ? admin.from('bank_tx_lines').select('tx_id').or(`revenue_line_id.in.(${lineIds.join(',')}),cost_line_id.in.(${lineIds.join(',')})`) : Promise.resolve({ data: [] }),
        hrIds.size ? admin.from('bank_transactions').select('id').in('hr_invoice_id', Array.from(hrIds)) : Promise.resolve({ data: [] }),
      ])
      add(q[0].data as never, 'id'); add(q[1].data as never, 'id'); add(q[2].data as never, 'tx_id'); add(q[3].data as never, 'tx_id'); add(q[4].data as never, 'id')
      if (ids.size) { const { data } = await admin.from('bank_transactions').select(cols).in('id', Array.from(ids)); txs = (data ?? []) as unknown as Tx[] }
    } else return { ok: false, errore: 'Indica un movimento o una fattura.' }
    if (!txs.length) return { ok: true, riferimenti: [] }

    const txIds = txs.map(t => t.id)
    const [alloc, lines, slips] = await Promise.all([
      admin.from('payment_allocations').select('id, tx_id, amount, revenue_line_id, cost_line_id, payout_id, f24_id, superseded').in('tx_id', txIds),
      admin.from('bank_tx_lines').select('tx_id, revenue_line_id, cost_line_id, amount').in('tx_id', txIds),
      admin.from('bank_tx_payslips').select('tx_id').in('tx_id', txIds),
    ])
    const lineIdsAll = Array.from(new Set([...txs.flatMap(t => [t.revenue_line_id, t.cost_line_id]), ...(alloc.data ?? []).flatMap(a => [a.revenue_line_id, a.cost_line_id]), ...(lines.data ?? []).flatMap(l => [l.revenue_line_id, l.cost_line_id])].filter((x): x is string => !!x)))
    const [rLab, cLab] = await Promise.all([
      lineIdsAll.length ? admin.from('pl_revenue_lines').select('id, label').in('id', lineIdsAll) : Promise.resolve({ data: [] }),
      lineIdsAll.length ? admin.from('pl_cost_lines').select('id, label').in('id', lineIdsAll) : Promise.resolve({ data: [] }),
    ])
    const label = new Map<string, string>([...(rLab.data ?? []), ...(cLab.data ?? [])].map(r => [r.id as string, String(r.label ?? 'riga')]))
    const relevant = (lineId: string | null) => !onlyLines || (!!lineId && onlyLines.has(lineId))
    const out: RiferimentoLegame[] = [], seen = new Set<string>()
    const push = (r: RiferimentoLegame) => { if (!seen.has(r.id)) { seen.add(r.id); out.push(r) } }
    for (const t of txs) {
      const mov = `${t.counterparty || t.description || 'Movimento'} · ${t.booked_on} · ${eur(Math.abs(Number(t.amount)))}`
      if (t.invoice_id && (!invoiceId || t.invoice_id === invoiceId)) push({ id: `fattura_diretta:${t.id}`, kind: 'fattura_diretta', txId: t.id, movimento: mov, titolo: 'Fattura collegata direttamente al movimento', dettaglio: 'Il vecchio collegamento diretto, precedente al registro raccordi.' })
      const lineRefs: [string | null, 'riga_ricavo' | 'riga_costo'][] = [[t.revenue_line_id, 'riga_ricavo'], [t.cost_line_id, 'riga_costo'],
        ...(lines.data ?? []).filter(l => l.tx_id === t.id).flatMap(l => [[l.revenue_line_id, 'riga_ricavo'], [l.cost_line_id, 'riga_costo']] as [string | null, 'riga_ricavo' | 'riga_costo'][])]
      for (const [lineId, kind] of lineRefs) if (lineId && relevant(lineId)) push({ id: `${kind}:${t.id}:${lineId}`, kind, txId: t.id, movimento: mov, titolo: `${kind === 'riga_ricavo' ? 'Riga di ricavo' : 'Riga di costo'}: ${label.get(lineId) ?? 'senza nome'}`, dettaglio: 'Collegamento al conto economico. Scollegandolo la riga torna da pagare.' })
      for (const a of (alloc.data ?? []).filter(a => a.tx_id === t.id && !a.superseded)) {
        const lineId = (a.revenue_line_id ?? a.cost_line_id) as string | null
        if (onlyLines && !relevant(lineId)) continue
        const dove = a.payout_id ? 'un compenso dei soci' : a.f24_id ? 'un F24' : lineId ? `la riga «${label.get(lineId) ?? 'senza nome'}»` : 'una destinazione'
        push({ id: `quota:${t.id}:${a.id}`, kind: 'quota', txId: t.id, movimento: mov, titolo: `Quota di ${eur(Number(a.amount))} assegnata a ${dove}`, dettaglio: 'Toglie la quota: il movimento torna scoperto di quella cifra.' })
      }
      if (!invoiceId && (slips.data ?? []).some(s => s.tx_id === t.id)) push({ id: `distinta_cedolini:${t.id}`, kind: 'distinta_cedolini', txId: t.id, movimento: mov, titolo: 'Distinta di cedolini', dettaglio: 'Slega i cedolini pagati da questo movimento.' })
      if (!invoiceId && t.payslip_id) push({ id: `busta_paga:${t.id}`, kind: 'busta_paga', txId: t.id, movimento: mov, titolo: 'Busta paga collegata', dettaglio: 'Toglie il collegamento diretto a un cedolino.' })
      if (t.hr_invoice_id && (!hrIds || hrIds.has(t.hr_invoice_id))) push({ id: `fattura_risorsa:${t.id}`, kind: 'fattura_risorsa', txId: t.id, movimento: mov, titolo: 'Fattura di una risorsa collegata', dettaglio: 'Toglie il collegamento alla fattura della risorsa.' })
    }
    return { ok: true, riferimenti: out }
  } catch (e) { return { ok: false, errore: e instanceof Error ? e.message : 'Lettura non riuscita.' } }
}

/** Toglie i legami scelti. Ognuno si rilegge dallo stato di adesso: uno già tolto non è un errore. */
export async function scollegaRiferimenti(ids: string[]): Promise<{ scollegati: number; errori: string[] }> {
  await requireLabAdmin()
  const uid = await requireEconomicsAdmin()
  if (!Array.isArray(ids) || !ids.length || ids.length > 100) return { scollegati: 0, errori: ['Scegli da 1 a 100 legami.'] }
  const db = createActorClient(uid)
  let ok = 0; const errori: string[] = []
  for (const id of ids) {
    const [kind, txId, extra] = String(id).split(':')
    try {
      if (!uuid(txId)) throw new Error('Legame non valido')
      if (kind === 'riga_ricavo' || kind === 'riga_costo') { if (!uuid(extra)) throw new Error('Riga non valida'); await annullaAbbinamento(txId, extra, kind === 'riga_ricavo' ? 'ricavo' : 'costo') }
      else if (kind === 'quota') { if (!uuid(extra)) throw new Error('Quota non valida'); await deallocate(extra) }
      else if (kind === 'distinta_cedolini') await unlinkPayslipsFromTx(txId)
      else if (kind === 'busta_paga' || kind === 'fattura_risorsa' || kind === 'fattura_diretta') {
        const field = kind === 'busta_paga' ? 'payslip_id' : kind === 'fattura_risorsa' ? 'hr_invoice_id' : 'invoice_id'
        const { error } = await db.from('bank_transactions').update({ [field]: null }).eq('id', txId)
        if (error) throw new Error(error.message)
      } else throw new Error('Tipo di legame non riconosciuto')
      ok++
    } catch (e) { errori.push(e instanceof Error ? e.message : 'Non scollegato') }
  }
  for (const path of ['/economics', '/economics/banca', '/economics/fatturazione', '/economics/verifiche', '/economics/raccordi', '/economics/conto-economico', '/economics/abbina', '/economics']) revalidatePath(path)
  return { scollegati: ok, errori }
}
