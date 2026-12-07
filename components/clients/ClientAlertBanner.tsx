'use client'

import { useMemo, useState } from 'react'
import { AlertTriangle, ChevronDown, Clock, RefreshCw, TrendingDown } from 'lucide-react'
import { hasContracts } from '@/lib/clients'
import type { RiskResult } from '@/lib/risk'
import type { Client } from '@/lib/types/database'

interface Alert {
  type: 'contratto' | 'pagamento' | 'stato' | 'rischio'
  message: string
  urgency: 'alta' | 'media'
}

function buildClientAlerts(client: Client, hideEconomics: boolean, hasBilling: boolean, risk?: RiskResult, paymentStatus?: string): Alert[] {
  const alerts: Alert[] = []
  const today = new Date()

  /* §178: un pagamento può essere scaduto solo se esiste qualcosa da pagare —
     una rata di contratto o una riga di conto economico. Senza, il valore in
     colonna è un residuo storico e l'avviso manda a cercare una fattura che
     nessuno ha mai emesso. */
  if (!hideEconomics && hasBilling && (paymentStatus ?? client.payment_status) === 'scaduto') {
    alerts.push({ type: 'pagamento', message: 'Pagamento segnato come scaduto — verifica lo stato fatture', urgency: 'alta' })
  }

  if (client.status === 'rosso') {
    alerts.push({ type: 'stato', message: 'Cliente in stato critico — verifica la situazione e aggiorna le note', urgency: 'alta' })
  }

  /* §197: dal motore, non dalla colonna. E l'avviso porta con sé i segnali che
     lo hanno acceso: «rischio alto» senza il perché non dice cosa fare. */
  if (risk?.score != null && risk.score >= 60) {
    const trend = risk.trend === 'peggiora' ? ' e in peggioramento' : ''
    const why = risk.factors.filter(f => f.score > 0).sort((a, b) => b.score - a.score).map(f => f.msg).join(' · ')
    alerts.push({
      type: 'rischio',
      message: `Rischio ${risk.score}/100${trend}${why ? ` — ${why}` : ''}`,
      urgency: risk.score >= 75 ? 'alta' : 'media',
    })
  }

  return alerts
}

const typeIcon: Record<Alert['type'], React.ReactNode> = {
  contratto: <RefreshCw className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden />,
  pagamento: <Clock className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden />,
  stato: <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden />,
  rischio: <TrendingDown className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden />,
}

const urgencyText: Record<Alert['urgency'], string> = { alta: 'text-error', media: 'text-warning' }

interface Props {
  client: Client
  hideEconomics?: boolean
  /** rate o righe di conto economico: senza, lo stato pagamenti non esiste */
  hasBilling?: boolean
  /** §197: rischio calcolato dal server */
  risk?: RiskResult
  /** stato pagamenti derivato dalle fatture e dalla banca: se c'è, vale più della colonna dell'anagrafica */
  paymentStatus?: string
  /** avvisi economici veri (fattura da emettere, fattura senza riscontro): arrivano dal server per chi vede i conti */
  economicAlerts?: React.ReactNode
}

/**
 * Gli avvisi non occupano più una riga ciascuno. In vista restano solo quelli che toccano i conti
 * (fatture da emettere o senza riscontro in banca), come pastiglie piccole; contratto, stato e rischio
 * sono «segnali» dietro un solo pulsante, e si leggono quando servono.
 * Lo stato pagamenti scritto sull'anagrafica non è più un avviso: per chi vede i conti lo dicono le fatture.
 */
export function ClientAlertBanner({ client, hideEconomics = false, hasBilling = false, risk, economicAlerts, paymentStatus }: Props) {
  const [open, setOpen] = useState(false)
  const signals = useMemo(() => {
    const all = buildClientAlerts(client, hideEconomics, hasBilling, risk, paymentStatus)
    return economicAlerts ? all.filter(a => a.type !== 'pagamento') : all
  }, [client, hideEconomics, hasBilling, risk, economicAlerts, paymentStatus])
  if (!economicAlerts && signals.length === 0) return null
  const worst = signals.some(s => s.urgency === 'alta')

  return (
    <div className="relative flex flex-wrap items-center justify-end gap-2">
      {economicAlerts}
      {signals.length > 0 && (
        <>
          <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open}
            className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-border px-3 py-1 text-2xs font-medium text-text-secondary hover:bg-surface-hover">
            <span className={`h-1.5 w-1.5 rounded-full ${worst ? 'bg-error' : 'bg-warning'}`} aria-hidden />
            {signals.length === 1 ? '1 segnale' : `${signals.length} segnali`}
            <ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden />
          </button>
          {open && (
            <ul className="absolute right-0 top-full z-30 mt-2 w-[min(28rem,calc(100vw-2rem))] space-y-2 rounded-xl border border-border bg-surface p-3 shadow-soft">
              {signals.map((a, i) => (
                <li key={i} className={`flex items-start gap-2 text-2xs leading-4 ${urgencyText[a.urgency]}`}>{typeIcon[a.type]}<span>{a.message}</span></li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  )
}
