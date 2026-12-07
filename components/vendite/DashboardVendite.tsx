'use client'

/**
 * §506 — la dashboard di Vendite. Grafici a una serie sola, in un colore solo:
 * qui si confrontano quantità, non categorie. Ogni barra porta il suo numero
 * scritto, quindi niente si legge solo dal colore o dal passaggio del mouse.
 */
import { useState } from 'react'
import { CrmAnalytics } from '@/components/sales/CrmAnalytics'
import { FasiProvider } from '@/components/sales/FasiContext'
import { PERIODI, nelPeriodo, type Periodo, type RigaAnalisi } from '@/lib/sales-analytics'
import { arriviPerSettimana, attivita, durata, primoContatto, type VoceDash } from '@/lib/sales-dashboard'
import { ETICHETTA_PASSO, PASSI } from '@/lib/sales-flusso'
import { plusDays, salesToday } from '@/lib/sales'

export type LeadAnalisi = RigaAnalisi & { id: string; created_at: string | null }
type Fasi = Omit<React.ComponentProps<typeof FasiProvider>, 'children'>

const riquadro = 'bg-surface border border-border rounded-2xl p-3 sm:p-4'
const barra = 'bg-gold'

function Cifra({ valore, nome, nota }: { valore: string; nome: string; nota: string }) {
  return (
    <div className={riquadro}>
      <p className="text-2xl font-bold text-text-primary tabular">{valore}</p>
      <p className="text-xs font-semibold text-text-secondary">{nome}</p>
      <p className="text-2xs text-text-tertiary">{nota}</p>
    </div>
  )
}

function Barre({ titolo, spiega, righe, massimo }: {
  titolo: string; spiega: string; massimo: number; righe: { nome: string; n: number; nota?: string }[]
}) {
  return (
    <section className={riquadro}>
      <h2 className="text-sm font-bold text-text-primary font-heading">{titolo}</h2>
      <p className="text-2xs text-text-tertiary mb-3">{spiega}</p>
      <ul className="space-y-2">
        {righe.map(r => (
          <li key={r.nome} className="flex items-center gap-2 text-xs" title={`${r.nome}: ${r.n}`}>
            <span className="w-32 sm:w-44 shrink-0 truncate text-text-secondary">{r.nome}</span>
            <span className="flex-1 min-w-0 flex items-center gap-2">
              <span className={`h-2.5 rounded-r ${barra}`} style={{ width: `${massimo ? (r.n / massimo) * 75 : 0}%` }} />
              <span className="tabular font-semibold text-text-primary whitespace-nowrap">{r.n}{r.nota ? <span className="font-normal text-text-tertiary"> {r.nota}</span> : null}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}

export function DashboardVendite({ lead, voci, nomi, fasi, adesso }: {
  lead: LeadAnalisi[]; voci: VoceDash[]; nomi: [string, string][]; fasi: Fasi; adesso: string
}) {
  const [periodo, setPeriodo] = useState<Periodo>('30')
  const ora = new Date(adesso)
  const nomeDi = new Map(nomi)
  const giorni = PERIODI.find(p => p.chiave === periodo)!.giorni
  const arrivati = nelPeriodo(lead, periodo, ora.getTime())
  const contatto = primoContatto(arrivati, voci)
  const fatte = attivita(voci, giorni === null ? null : plusDays(salesToday(ora), -giorni))
  const settimane = arriviPerSettimana(lead, ora)
  const picco = Math.max(1, ...settimane.map(s => s.quanti))
  const quota = (n: number) => contatto.totale ? `(${Math.round((n / contatto.totale) * 100)}%)` : ''
  const giorno = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('it-IT', { day: 'numeric', month: 'short', timeZone: 'UTC' })

  return (
    <div className="space-y-4">
      <div role="radiogroup" aria-label="Periodo" className="-mx-3 flex gap-1.5 overflow-x-auto px-3 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
        {PERIODI.map(p => (
          <button key={p.chiave} type="button" role="radio" aria-checked={periodo === p.chiave} onClick={() => setPeriodo(p.chiave)}
            className={`min-h-10 shrink-0 text-sm font-semibold px-4 rounded-xl border ${periodo === p.chiave ? 'bg-gold text-on-gold border-gold' : 'border-border text-text-secondary hover:text-text-primary hover:bg-surface-hover'}`}>
            {p.etichetta}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Cifra valore={String(arrivati.length)} nome="Lead arrivati" nota="nel periodo" />
        <Cifra valore={contatto.totale ? `${Math.round((contatto.passi.chiamata / contatto.totale) * 100)}%` : 'n/d'} nome="Chiamati"
          nota={`${contatto.passi.chiamata} su ${contatto.totale} arrivati`} />
        <Cifra valore={durata(contatto.oreMediane)} nome="Tempo alla prima chiamata"
          nota={contatto.campione ? `mediana su ${contatto.campione} lead` : 'nessuna chiamata registrata'} />
        <Cifra valore={String(fatte.tutte.totale)} nome="Contatti fatti" nota="chiamate, email, messaggi, meeting" />
      </div>

      <section className={riquadro}>
        <h2 className="text-sm font-bold text-text-primary font-heading">Lead arrivati per settimana</h2>
        <p className="text-2xs text-text-tertiary mb-3">Ultime 12 settimane, qualunque sia il periodo scelto</p>
        <ol className="flex items-end gap-0.5 h-40">
          {settimane.map(s => (
            <li key={s.dal} className="flex-1 min-w-0 h-full flex flex-col justify-end items-center gap-1" title={`Settimana del ${giorno(s.dal)}: ${s.quanti} lead`}>
              <span className="text-2xs tabular text-text-secondary">{s.quanti}</span>
              <span className={`w-full max-w-8 rounded-t ${barra}`} style={{ height: `${(s.quanti / picco) * 70}%` }} aria-hidden />
              <span className="sr-only">settimana del {giorno(s.dal)}</span>
            </li>
          ))}
        </ol>
        <div className="flex justify-between text-2xs text-text-tertiary pt-1 border-t border-border">
          <span>{giorno(settimane[0].dal)}</span><span>{giorno(settimane[settimane.length - 1].dal)}</span>
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <Barre titolo="Primo contatto" spiega="Dei lead arrivati nel periodo, quanti hanno ricevuto ogni passo" massimo={contatto.totale}
          righe={[{ nome: 'Arrivati', n: contatto.totale }, ...PASSI.map(p => ({ nome: ETICHETTA_PASSO[p], n: contatto.passi[p], nota: quota(contatto.passi[p]) }))]} />
        <Barre titolo="Contatti per canale" spiega="Quelli fatti da noi nel periodo" massimo={Math.max(1, fatte.tutte.chiamata, fatte.tutte.email, fatte.tutte.whatsapp, fatte.tutte.meeting)}
          righe={[{ nome: 'Chiamate', n: fatte.tutte.chiamata }, { nome: 'Email', n: fatte.tutte.email }, { nome: 'WhatsApp', n: fatte.tutte.whatsapp }, { nome: 'Meeting', n: fatte.tutte.meeting }]} />
      </div>

      {fatte.persone.length > 0 && (
        <section className={riquadro}>
          <h2 className="text-sm font-bold text-text-primary font-heading mb-2">Chi ha lavorato i lead</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-2xs text-text-tertiary border-b border-border">
                  {['Persona', 'Chiamate', 'Email', 'WhatsApp', 'Meeting', 'Totale'].map((h, i) => (
                    <th key={h} scope="col" className={`py-1.5 px-2 font-semibold ${i ? 'text-right' : 'text-left'}`}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {fatte.persone.map(p => (
                  <tr key={p.id} className="border-b border-border last:border-0">
                    <td className="py-1.5 px-2 text-text-primary">{nomeDi.get(p.id) ?? 'Ex collega'}</td>
                    {[p.chiamata, p.email, p.whatsapp, p.meeting].map((n, i) => <td key={i} className="py-1.5 px-2 text-right tabular text-text-secondary">{n}</td>)}
                    <td className="py-1.5 px-2 text-right tabular font-semibold text-text-primary">{p.totale}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <h2 className="text-lg font-bold text-text-primary font-heading pt-2">Conversione</h2>
      <FasiProvider {...fasi}>
        <CrmAnalytics righe={lead} totale={lead.length} nomeDi={nomeDi} periodo={periodo} />
      </FasiProvider>
    </div>
  )
}
