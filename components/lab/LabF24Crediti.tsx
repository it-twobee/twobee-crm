'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { annullaF24PagatoConCrediti, confermaF24PagatoConCrediti } from '@/app/actions/lab-f24-crediti'

const btn = 'inline-flex min-h-11 items-center rounded-xl border border-border-interactive px-3 text-sm text-text-primary hover:bg-surface-hover disabled:opacity-50'

export default function LabF24Crediti({ id, totale, oggi, pagatoConCrediti, puoiConfermare }: { id: string; totale: string; oggi: string; pagatoConCrediti: boolean; puoiConfermare: boolean }) {
  const router = useRouter()
  const [aperto, setAperto] = useState(false)
  const [data, setData] = useState(oggi)
  const [errore, setErrore] = useState('')
  const [pending, start] = useTransition()
  const esegui = (f: () => Promise<{ ok: true } | { ok: false; message: string }>) => start(async () => {
    setErrore('')
    const r = await f()
    if (!r.ok) setErrore(r.message); else { setAperto(false); router.refresh() }
  })
  if (pagatoConCrediti) return <div className="space-y-2">
    <p className="text-2xs text-text-secondary">Questo modello è contato come utilizzo nel conto «Crediti d’imposta». Se la conferma era sbagliata, annullala: il saldo torna com’era.</p>
    <button type="button" className={btn} disabled={pending} onClick={() => { if (window.confirm('Annullare il pagamento con i crediti? Il modello torna «da pagare» e il saldo crediti si ripristina.')) esegui(() => annullaF24PagatoConCrediti(id)) }}>Annulla il pagamento con i crediti</button>
    {errore && <p role="alert" className="text-2xs text-warning">{errore}</p>}</div>
  if (!puoiConfermare) return null
  return <div className="space-y-2">
    {!aperto ? <button type="button" className={btn} onClick={() => setAperto(true)}>L’ho pagato con i crediti d’imposta</button> : <div className="space-y-2 rounded-xl border border-border p-3">
      <p className="text-sm text-text-primary">Confermi che questo F24 da <strong>{totale}</strong> è stato compensato con i crediti d’imposta, senza bonifico?</p>
      <p className="text-2xs text-text-secondary">Il modello risulterà pagato e lo stesso importo verrà scalato dal saldo dei crediti d’imposta (si vede subito nella pagina Crediti d’imposta). Controlla che il saldo basti.</p>
      <label className="block text-2xs text-text-secondary">Data della compensazione<input type="date" value={data} max={oggi} onChange={e => setData(e.target.value)} className="mt-1 block min-h-11 rounded-xl border border-border-interactive bg-surface px-3 text-sm text-text-primary" /></label>
      <div className="flex flex-wrap gap-2"><button type="button" className="min-h-11 rounded-xl bg-gold px-4 text-sm font-semibold text-on-gold disabled:opacity-50" disabled={pending || !data} onClick={() => esegui(() => confermaF24PagatoConCrediti(id, data))}>{pending ? 'Salvo…' : 'Sì, conferma'}</button>
        <button type="button" className={btn} disabled={pending} onClick={() => setAperto(false)}>Annulla</button></div>
      {errore && <p role="alert" className="text-2xs text-warning">{errore}</p>}</div>}
  </div>
}
