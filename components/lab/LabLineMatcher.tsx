'use client'
import { useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { Check, AlertTriangle } from 'lucide-react'
import { collegaFatturaRighe, confermaSuggerite } from '@/app/actions/catena'
import { eur2 } from '@/lib/money'

export type MatcherLine = { id: string; month: string; amount: number; label: string }
export type MatcherCard = { invoiceId: string; number: string; issuedOn: string; taxable: number; clientId: string; client: string; suggested: string[]; lines: MatcherLine[] }

const cents = (n: number) => Math.round(n * 100)

function Card({ card, onDone }: { card: MatcherCard; onDone: (msg: string) => void }) {
  const [sel, setSel] = useState<string[]>(card.suggested)
  const [force, setForce] = useState(false)
  const [error, setError] = useState('')
  const [pending, start] = useTransition()
  const sum = card.lines.filter(l => sel.includes(l.id)).reduce((t, l) => t + l.amount, 0)
  const diff = (cents(sum) - cents(card.taxable)) / 100
  const fits = sel.length > 0 && diff === 0
  const toggle = (id: string) => { setForce(false); setError(''); setSel(s => s.includes(id) ? s.filter(x => x !== id) : [...s, id]) }
  const go = () => start(async () => {
    try { const r = await collegaFatturaRighe(card.invoiceId, sel, force); onDone(`${card.number} collegata a ${r.righe} ${r.righe === 1 ? 'riga' : 'righe'}`) }
    catch (e) { setError(e instanceof Error ? e.message : 'Non riuscito') }
  })
  return (
    <li className="rounded-2xl border border-border bg-surface p-4 space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="min-w-0 text-sm font-semibold text-text-primary"><Link href={`/clienti/${card.clientId}?tab=5`} className="hover:underline">{card.client}</Link> <span className="font-normal text-text-secondary">· {card.number} del {card.issuedOn}</span></p>
        <p className="text-sm font-semibold tabular-nums text-text-primary">{eur2(card.taxable)} <span className="text-2xs font-normal text-text-secondary">imponibile</span></p>
      </div>
      {card.lines.length === 0
        ? <p className="rounded-xl bg-warning-dim p-3 text-2xs text-warning">Il cliente non ha righe libere nel conto economico. Se la fattura va contata, manca l’accordo o la rata: <Link href={`/clienti/${card.clientId}?tab=5`} className="underline">apri l’Economics del cliente</Link>.</p>
        : <>
          <fieldset><legend className="mb-1 text-2xs text-text-secondary">Righe del conto economico che questa fattura copre</legend>
            <ul className="grid gap-1.5 sm:grid-cols-2">{card.lines.map(l => (
              <li key={l.id}><label className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-3 text-sm ${sel.includes(l.id) ? 'border-gold bg-surface-active' : 'border-border hover:bg-surface-hover'}`}>
                <input type="checkbox" checked={sel.includes(l.id)} onChange={() => toggle(l.id)} className="accent-gold" />
                <span className="min-w-0 flex-1"><span className="font-medium text-text-primary">{new Date(`${l.month.slice(0, 7)}-01T12:00:00`).toLocaleDateString('it-IT', { month: 'long', year: 'numeric' })}</span><span className="block truncate text-2xs text-text-secondary">{l.label || 'Riga'}</span></span>
                <span className="tabular-nums text-text-primary">{eur2(l.amount)}</span>
              </label></li>))}</ul>
          </fieldset>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p role="status" className={`flex items-center gap-1.5 text-2xs font-semibold ${fits ? 'text-success' : sel.length ? 'text-warning' : 'text-text-secondary'}`}>
              {fits ? <><Check className="h-4 w-4" aria-hidden />Torna: {eur2(sum)}</> : sel.length ? <><AlertTriangle className="h-4 w-4" aria-hidden />Scelte {eur2(sum)} · {diff > 0 ? `${eur2(diff)} in più della fattura` : `mancano ${eur2(-diff)}`}</> : 'Spunta le righe che questa fattura copre'}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {sel.length > 0 && !fits && <label className="flex min-h-11 items-center gap-2 text-2xs text-text-secondary"><input type="checkbox" checked={force} onChange={e => setForce(e.target.checked)} className="accent-gold" />Collega anche se non torna</label>}
              <button type="button" onClick={go} disabled={pending || !sel.length || (!fits && !force)} className="min-h-11 rounded-xl bg-gold px-4 text-sm font-semibold text-on-gold disabled:opacity-40">{pending ? 'Collego…' : 'Collega'}</button>
            </div>
          </div>
        </>}
      {error && <p role="alert" className="text-2xs text-error">{error}</p>}
    </li>
  )
}

export default function LabLineMatcher({ cards }: { cards: MatcherCard[] }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [message, setMessage] = useState('')
  const withSuggestion = useMemo(() => cards.filter(c => c.suggested.length).map(c => c.invoiceId), [cards])
  const done = (m: string) => { setMessage(m); router.refresh() }
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-text-secondary"><span className="font-semibold text-text-primary">{cards.length}</span> {cards.length === 1 ? 'fattura da collegare' : 'fatture da collegare'}. Le righe suggerite sono già spuntate, dalla più vecchia: controlla e premi «Collega».</p>
        {withSuggestion.length > 1 && <button type="button" disabled={pending} onClick={() => start(async () => {
          try { const r = await confermaSuggerite(withSuggestion.slice(0, 100)); done(`${r.agganciate} fatture collegate a ${r.righe} righe`) } catch (e) { setMessage(e instanceof Error ? e.message : 'Non riuscito') }
        })} className="min-h-11 rounded-xl border border-border-interactive px-4 text-sm font-semibold text-text-primary hover:bg-surface-hover disabled:opacity-50">{pending ? 'Collego…' : `Conferma tutti i suggerimenti (${withSuggestion.length})`}</button>}
      </div>
      {message && <p role="status" className="rounded-xl bg-success-dim p-3 text-sm text-success">{message}</p>}
      <ul className="space-y-3">{cards.map(c => <Card key={c.invoiceId} card={c} onDone={done} />)}</ul>
    </div>
  )
}
