'use client'

/**
 * §567 — la mappa dei contatti: i conteggi per canale, e una catena di interazioni dove si vedono i giorni fra
 * l'una e l'altra e si distinguono — per un colore e una riga di motivo — quelle che hanno cambiato la storia
 * (`lib/sales-mappa.ts`). Le altre, quelle di routine, si aprono a richiesta.
 */
import { useMemo, useState } from 'react'
import { CalendarCheck, FileSignature, FileText, Mail, MessageCircle, Phone, StickyNote, Star, Users } from 'lucide-react'
import { mappaContatti, type Esito } from '@/lib/sales-mappa'
import { ETICHETTA_ESITO, ETICHETTA_TIPO, quandoContatto, type TipoVoce, type Voce } from '@/lib/sales-timeline'

const ICONA: Partial<Record<TipoVoce, typeof Phone>> = {
  chiamata: Phone, email: Mail, whatsapp: MessageCircle, meeting: Users, nota: StickyNote, preventivo: FileText, contratto: FileSignature,
}
const PUNTO: Record<Esito, string> = {
  risposta: 'bg-success-dim text-success border-success',
  senza_risposta: 'bg-surface-active text-text-tertiary border-border',
  neutro: 'bg-info-dim text-info border-info',
}
const quanto = (g: number | null) => g == null ? '' : g === 0 ? 'lo stesso giorno' : g === 1 ? 'il giorno dopo' : `dopo ${g} giorni`

export function MappaContatti({ voci }: { voci: Voce[] }) {
  const m = useMemo(() => mappaContatti(voci, Date.now()), [voci])
  const [tutte, setTutte] = useState(false)
  if (m.totale === 0) return null

  const nodi = tutte ? m.nodi : m.nodi.filter(n => n.importante)
  const ordinati = [...nodi].reverse() // il più recente in alto
  const avviso = m.silenzioGiorni != null && m.silenzioGiorni >= 7
    ? `Nessun contatto da ${m.silenzioGiorni} giorni`
    : m.seriePersa >= 2 ? `${m.seriePersa} tentativi di fila senza risposta` : null

  return (
    <section aria-label="Mappa dei contatti" className="space-y-3 rounded-2xl border border-border bg-surface p-3">
      <div className="flex items-baseline justify-between gap-2">
        <h4 className="text-sm font-bold text-text-primary font-heading">Mappa dei contatti</h4>
        <p className="text-xs text-text-secondary tabular">{m.totale} interazioni · {m.risposte} con risposta</p>
      </div>

      <ul className="flex flex-wrap gap-1.5" aria-label="Conteggio per canale">
        {m.conteggi.map(c => {
          const I = ICONA[c.tipo] ?? StickyNote
          return (
            <li key={c.tipo} className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-border bg-background px-2.5 text-sm text-text-primary">
              <I className="h-4 w-4 text-text-tertiary" aria-hidden />
              <span className="font-bold tabular">{c.totale}</span>
              <span className="text-xs text-text-secondary">{ETICHETTA_TIPO[c.tipo].toLowerCase()}{c.risposte > 0 && c.tipo !== 'nota' ? ` · ${c.risposte} ✓` : ''}</span>
            </li>
          )
        })}
      </ul>

      {avviso && <p className="rounded-lg bg-warning-dim px-3 py-2 text-xs font-semibold text-warning">{avviso}</p>}

      <ol className="relative space-y-0">
        {ordinati.map((n, i) => {
          const I = ICONA[n.voce.type] ?? CalendarCheck
          const ultimo = i === ordinati.length - 1
          return (
            <li key={n.voce.id} className="relative flex gap-3 pb-4 last:pb-0">
              {!ultimo && <span className="absolute left-[15px] top-8 bottom-0 w-px bg-border" aria-hidden />}
              <span className={`relative z-10 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border ${PUNTO[n.esito]} ${n.importante ? 'ring-2 ring-gold' : ''}`}>
                <I className="h-4 w-4" aria-hidden />
              </span>
              <div className="min-w-0 flex-1 pt-0.5">
                {n.importante && n.perche && (
                  <p className="inline-flex items-center gap-1 text-xs font-bold text-gold-text"><Star className="h-3.5 w-3.5" aria-hidden />{n.perche}</p>
                )}
                <p className="text-sm text-text-primary">
                  {ETICHETTA_TIPO[n.voce.type]}
                  {n.voce.outcome ? ` · ${ETICHETTA_ESITO[n.voce.outcome] ?? n.voce.outcome}` : ''}
                  {n.voce.direction ? ` · ${n.voce.direction === 'entrata' ? 'ricevuto' : 'inviato'}` : ''}
                </p>
                <p className="text-xs text-text-tertiary">
                  {quandoContatto(n.voce.occurred_at, n.voce.has_time, Date.now())}{n.dopoGiorni != null ? ` · ${quanto(n.dopoGiorni)}` : ''}
                </p>
                {n.voce.content && <p className="mt-0.5 line-clamp-2 text-xs text-text-secondary">{n.voce.content}</p>}
              </div>
            </li>
          )
        })}
      </ol>

      {m.nodi.length > m.importanti && (
        <button type="button" onClick={() => setTutte(v => !v)} className="min-h-10 w-full text-sm font-semibold text-gold-text underline">
          {tutte ? 'Mostra solo le importanti' : `Mostra tutte le ${m.totale} interazioni (${m.importanti} importanti)`}
        </button>
      )}
    </section>
  )
}
