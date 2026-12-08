import { labViewGroup, labViewItem } from '@/components/lab/labViewStyles'
import Link from '@/components/lab/LabLink'
import { requireLabAdmin } from '@/lib/lab-guard'
import { loadLabInvoices } from '@/lib/lab-invoices-load'
import type { LabInvoice } from '@/lib/lab-invoices'
import { romeToday } from '@/lib/lab-bank'
import { eur2 } from '@/lib/money'
import { isCreditNote, isDebitNote, isVoided, managed, withRectifications } from '@/lib/invoices'
import { createAdminClient } from '@/lib/supabase/admin'
import { contoCrediti, type TaxCredit, type TaxCreditUse } from '@/lib/tax-credits'
import { DeleteButton, NewCredit, NewUse, type OpenInvoice } from '@/components/lab/LabTaxCredits'

export const dynamic = 'force-dynamic'

type Row = Record<string, unknown>

export default async function CreditiImpostaPage() {
  await requireLabAdmin()
  const today = romeToday()
  const db = createAdminClient()
  const [cr, us, ln, f24, mk, inv] = await Promise.all([
    db.from('tax_credits').select('id, assigned_on, grantor, kind, amount, expires_on, note').order('assigned_on', { ascending: false }),
    db.from('tax_credit_uses').select('id, credit_id, used_on, amount, note').order('used_on', { ascending: false }),
    db.from('tax_credit_invoices').select('credit_id, invoice_id, amount'),
    db.from('f24_documents').select('id, due_date, paid_on, total, doc_ref, paid_via').eq('paid_via', 'crediti').not('paid_on', 'is', null),
    // fatture segnate «compensate con crediti fiscali»: il credito ricevuto, anche se nessuna cessione è stata registrata
    db.from('invoice_bank_marks').select('invoice_id, source, marked_at').eq('status', 'pagata_esterna'),
    loadLabInvoices(today),
  ])
  const nav = <nav aria-label="Area risorse e tasse" className={labViewGroup}><Link href="/economics/risorse" className={labViewItem}>Risorse</Link><Link href="/economics/risorse?vista=versamenti" className={labViewItem}>F24 e versamenti</Link><Link href="/economics/risorse?vista=analytics" className={labViewItem}>Analytics</Link><Link href="/economics/iva" className={labViewItem}>IVA</Link><span aria-current="page" className={labViewItem}>Crediti d’imposta</span></nav>
  const header = <header><h1 className="text-xl font-semibold text-text-primary">Crediti d’imposta</h1><p className="text-sm text-text-secondary">Un conto a parte: le cessioni ricevute dai clienti entrano, le compensazioni negli F24 escono. Il saldo si aggiorna da solo.</p></header>
  const err = cr.error ?? us.error ?? ln.error
  if (err) {
    const missing = ['42P01', 'PGRST205'].includes(err.code ?? '')
    return <div className="min-h-full min-w-0 break-words max-w-5xl mx-auto px-4 py-4 space-y-4">{header}{nav}<p role="alert" className="rounded-xl bg-warning-dim p-3 text-sm text-warning">{missing ? 'Crediti d’imposta da attivare: manca la migration sul database. Applicala e ricarica.' : 'Crediti non disponibili. Ricarica per riprovare.'}</p></div>
  }
  const crRows = (cr.data ?? []) as Row[], usRows = (us.data ?? []) as Row[], lnRows = (ln.data ?? []) as Row[]
  const credits: TaxCredit[] = crRows.map(c => ({ id: String(c.id), assignedOn: String(c.assigned_on), grantor: String(c.grantor), kind: String(c.kind ?? ''), amount: Number(c.amount), expiresOn: (c.expires_on as string) ?? null }))
  const noteOf = new Map(crRows.map(c => [String(c.id), String(c.note ?? '')]))
  const uses: TaxCreditUse[] = usRows.map(u => ({ id: String(u.id), creditId: (u.credit_id as string) ?? null, usedOn: String(u.used_on), amount: Number(u.amount) }))
  // un F24 pagato con i crediti è una compensazione anche senza essere stata scritta a mano
  const f24Crediti: TaxCreditUse[] = f24.error ? [] : ((f24.data ?? []) as Row[]).map(d => ({ id: `f24:${d.id}`, creditId: null, usedOn: String(d.paid_on), amount: Number(d.total) }))
  /* Una fattura segnata come compensata con crediti fiscali e non legata a una cessione è già credito nostro:
     il cliente ha saldato cedendolo, e non l'abbiamo ancora usato. Entra nel conto come «utilizzabile oggi»,
     un credito per cliente, senza bisogno di registrare nulla. Registrare la cessione serve solo ad aggiungere data e scadenza. */
  const invoiceById = inv.ok ? new Map(inv.invoices.map(i => [i.id, i])) : new Map<string, LabInvoice>()
  const collegate = new Set(lnRows.map(l => String(l.invoice_id)))
  const implicite = new Map<string, { grantor: string; amount: number; since: string; fatture: { number: string; total: number }[] }>()
  if (inv.ok && !mk.error) for (const m of (mk.data ?? []) as Row[]) {
    const f = invoiceById.get(String(m.invoice_id))
    if (!f || f.direction !== 'emessa' || f.sign <= 0 || collegate.has(f.id) || !/credit/i.test(String(m.source ?? ''))) continue
    const cur = implicite.get(f.counterpartyName) ?? { grantor: f.counterpartyName, amount: 0, since: String(m.marked_at ?? '').slice(0, 10) || today, fatture: [] }
    cur.amount = Math.round((cur.amount + f.total) * 100) / 100
    cur.fatture.push({ number: f.number, total: f.total })
    const quando = String(m.marked_at ?? '').slice(0, 10); if (quando && quando < cur.since) cur.since = quando
    implicite.set(f.counterpartyName, cur)
  }
  const creditiImpliciti: TaxCredit[] = Array.from(implicite.entries()).map(([nome, c]) => ({ id: `fatture:${nome}`, assignedOn: c.since, grantor: c.grantor, kind: 'Da fatture segnate come compensate con crediti fiscali', amount: c.amount, expiresOn: null }))
  const conto = contoCrediti([...credits, ...creditiImpliciti], [...uses, ...f24Crediti], today)
  const linksOf = (id: string) => lnRows.filter(l => l.credit_id === id) as unknown as { invoice_id: string; amount: number }[]
  const linked = new Set(lnRows.map(l => String(l.invoice_id)))
  // solo fatture aperte: né note di credito né di debito, né fatture già annullate per intero da una nota
  const open: OpenInvoice[] = inv.ok ? withRectifications(inv.invoices)
    .filter(i => i.direction === 'emessa' && i.sign > 0 && !isCreditNote(i.docType) && !isDebitNote(i.docType) && !isVoided(i) && managed(i) && !linked.has(i.id))
    .filter(i => { const st = inv.bankDocuments?.invoices.get(i.id)?.state; return st !== 'coperta' && st !== 'pagata_esterna' && st !== 'importo_zero' })
    .sort((a, b) => a.issuedOn.localeCompare(b.issuedOn))
    .map(i => ({ id: i.id, label: `${i.number} · ${i.counterpartyName}`, date: i.issuedOn, total: i.total })) : []
  const tile = (title: string, value: string, note: string, tone = 'text-text-primary') => <div className="rounded-xl border border-border bg-surface p-3"><p className="text-2xs text-text-secondary">{title}</p><p className={`text-lg font-semibold tabular ${tone}`}>{value}</p><p className="text-2xs text-text-tertiary">{note}</p></div>
  const movimenti = [
    ...usRows.map(u => ({ id: String(u.id), usedOn: String(u.used_on), amount: Number(u.amount), f24: false, note: String(u.note ?? '') })),
    ...f24Crediti.map(u => ({ id: u.id, usedOn: u.usedOn, amount: u.amount, f24: true, note: 'F24 pagato con i crediti' })),
  ].sort((a, b) => b.usedOn.localeCompare(a.usedOn))
  return <div className="min-h-full min-w-0 break-words max-w-5xl mx-auto px-4 py-4 sm:px-6 space-y-4">
    {header}{nav}
    <section aria-label="Saldo" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {tile('Saldo del conto', eur2(conto.saldo), `${eur2(conto.entrate)} ceduti − ${eur2(conto.utilizzi)} compensati`, conto.saldo < 0 ? 'text-error' : 'text-text-primary')}
      {tile('Utilizzabile oggi', eur2(conto.utilizzabile), 'crediti non scaduti')}
      {tile('In scadenza (90 giorni)', eur2(conto.inScadenza), 'da compensare prima della scadenza', conto.inScadenza > 0 ? 'text-warning' : 'text-text-primary')}
      {tile('Scaduto non usato', eur2(conto.scaduto), 'non più compensabile', conto.scaduto > 0 ? 'text-error' : 'text-text-primary')}
    </section>
    {conto.scoperto > 0.005 && <p role="alert" className="rounded-xl bg-warning-dim p-3 text-sm text-warning">Compensazioni oltre il credito disponibile: {eur2(conto.scoperto)}. Manca una cessione o una data è sbagliata.</p>}
    <section aria-label="Cessioni" className="space-y-3">
      <h2 className="text-base font-semibold text-text-primary">Cessioni ricevute</h2>
      {conto.rows.length === 0 ? <p className="rounded-xl border border-dashed border-border-strong p-4 text-sm text-text-secondary">Nessuna cessione registrata. Segna una fattura come «compensata con crediti fiscali» oppure registra una cessione qui sotto: il credito compare da solo nel saldo.</p> : <ul className="grid gap-3">
        {conto.rows.slice().sort((a, b) => b.assignedOn.localeCompare(a.assignedOn)).map(r => {
          const implicita = r.id.startsWith('fatture:')
          const fatture = implicita ? (implicite.get(r.id.slice(8))?.fatture ?? []).map(f => ({ key: f.number, label: f.number, total: f.total })) : linksOf(r.id).map(l => { const i = invoiceById.get(l.invoice_id); return { key: l.invoice_id, label: i ? i.number : 'fattura', total: Number(l.amount) } })
          const usato = r.amount > 0 ? Math.min(100, Math.round((r.used / r.amount) * 100)) : 0
          return <li key={r.id} className="rounded-2xl border border-border bg-surface p-4 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-base font-semibold text-text-primary">{r.grantor}</p>
                <p className="text-2xs text-text-tertiary">{implicita ? 'Da fatture segnate come compensate con crediti fiscali' : `Cessione del ${r.assignedOn}${r.kind ? ` · ${r.kind}` : ''}`}{implicita ? ` · dal ${r.assignedOn}` : ''}</p>
              </div>
              <div className="text-right">
                <p className="whitespace-nowrap text-xl font-semibold tabular text-text-primary">{eur2(r.residual)}</p>
                <p className="text-2xs text-text-tertiary">residuo utilizzabile</p>
              </div>
            </div>
            <div role="img" aria-label={`Usato ${usato}% del credito`} className="h-1.5 overflow-hidden rounded-full bg-surface-active"><div className="h-full rounded-full bg-gold" style={{ width: `${usato}%` }} /></div>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
              {[['Importo', eur2(r.amount), ''], ['Usato', eur2(r.used), ''], ['Residuo', eur2(r.residual), ''], ['Scadenza', r.expiresOn ? `${r.expiresOn}${r.expired ? ' · scaduto' : r.expiringSoon ? ' · in scadenza' : ''}` : 'Nessuna scadenza', r.expired ? 'text-error' : r.expiringSoon ? 'text-warning' : '']].map(([k, v, tone]) =>
                <div key={k}><dt className="text-2xs text-text-tertiary">{k}</dt><dd className={`whitespace-nowrap text-sm tabular ${tone || 'text-text-primary'}`}>{v}</dd></div>)}
            </dl>
            <div>
              <p className="mb-1 text-2xs text-text-tertiary">Fatture chiuse con questo credito</p>
              {fatture.length ? <ul className="flex flex-wrap gap-1.5">{fatture.map(f => <li key={f.key} className="whitespace-nowrap rounded-full bg-surface-hover px-2.5 py-1 text-2xs text-text-secondary"><span className="font-semibold text-text-primary">{f.label}</span> · {eur2(f.total)}</li>)}</ul> : <p className="text-2xs text-text-tertiary">Nessuna fattura collegata.</p>}
            </div>
            {(noteOf.get(r.id) || !implicita) && <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2">
              <p className="text-2xs text-text-tertiary">{noteOf.get(r.id) ?? ''}</p>
              {!implicita && <DeleteButton op="delete" id={r.id} label={`Elimina la cessione di ${r.grantor}`} />}
            </div>}
          </li>
        })}
      </ul>}
    </section>
    <section aria-label="Compensazioni" className="space-y-2"><h2 className="text-base font-semibold text-text-primary">Compensazioni negli F24</h2>
      {movimenti.length === 0 ? <p className="text-sm text-text-secondary">Nessuna compensazione registrata.</p> : <ul className="divide-y divide-border rounded-xl border border-border">
        {movimenti.map(u => <li key={u.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm"><span>{u.usedOn} · {eur2(u.amount)}{u.note ? <span className="text-2xs text-text-tertiary"> · {u.note}</span> : null}</span>{!u.f24 && <DeleteButton op="delete_use" id={u.id} label={`Elimina la compensazione del ${u.usedOn}`} />}</li>)}
      </ul>}
    </section>
    <div className="grid gap-4 lg:grid-cols-2"><NewCredit open={open} today={today} /><NewUse today={today} credits={conto.rows.map(r => ({ id: r.id, label: `${r.grantor} · ${r.assignedOn} · residuo ${eur2(r.residual)}` }))} /></div>
    <p className="text-2xs text-text-tertiary">Una cessione chiude le fatture che indichi come «pagate da fonte esterna – Cessione crediti d’imposta»: non contano come incassato in banca e non sono più un credito da recuperare.</p>
  </div>
}
