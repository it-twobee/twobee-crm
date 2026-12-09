import LabF24Crediti from '@/components/lab/LabF24Crediti'
import { TONO } from '@/components/lab/labTone'
import { F24_STATI, meseIt, type F24Vista } from '@/lib/lab-f24-vista'
import { eur2 } from '@/lib/money'

const m = (n: number | null) => n == null ? 'n/d' : eur2(n)

export default function LabF24Scheda({ v, oggi }: { v: F24Vista; oggi: string }) {
  const s = F24_STATI[v.stato]
  return <div className="space-y-3">
    <div className="flex flex-wrap items-center gap-2"><span className={`rounded-full px-2 py-0.5 text-2xs font-semibold ${TONO[s.tono]}`}>{s.label}</span>
      <span className="text-sm font-semibold text-text-primary tabular-nums">{m(v.totale)}</span><span className="text-2xs text-text-secondary">da versare entro il {v.scadenza || 'n/d'}</span></div>
    <p className="text-sm text-text-secondary">{v.spiegazione}</p>
    <div><h3 className="text-sm font-semibold text-text-primary">Che cosa si sta pagando{v.mensilita.length ? ` · ${v.mensilita.length === 1 ? 'mensilità' : 'mensilità'} ${v.mensilita.map(meseIt).join(', ')}` : ''}</h3>
      <ul className="mt-1 divide-y divide-border rounded-xl border border-border">{v.copre.map(c => <li key={c.kind} className="flex flex-col gap-1 px-3 py-2 sm:flex-row sm:items-baseline sm:justify-between">
        <div className="min-w-0"><p className="text-sm text-text-primary">{c.titolo}{c.mensilita.length ? <span className="text-2xs text-text-secondary"> · {c.mensilita.map(meseIt).join(', ')}</span> : null}</p><p className="text-2xs text-text-tertiary">{c.spiega}</p></div>
        <p className={`shrink-0 text-sm tabular-nums ${c.segno < 0 ? 'text-success' : 'text-text-primary'}`}>{c.segno < 0 ? '− ' : ''}{eur2(c.importo)}</p></li>)}</ul>
      <p className="mt-1 text-2xs text-text-tertiary">Totale da versare = somma dei tributi − crediti a compensazione. È una sola uscita dal conto, non tante.</p></div>
    <dl className="grid gap-2 sm:grid-cols-3">{[['Pagato in banca', v.quotaBanca == null ? 'nessun movimento raccordato' : eur2(v.quotaBanca)], ['Pagato con i crediti', v.pagatoVia === 'crediti' ? m(v.totale) : 'no'], ['Senza prova', v.stato === 'pagato_banca' || v.stato === 'pagato_crediti' ? '0,00 €' : m(v.mancaProva)]].map(([k, x]) =>
      <div key={k} className="rounded-xl border border-border p-2"><dt className="text-2xs text-text-secondary">{k}</dt><dd className="text-sm font-semibold text-text-primary">{x}</dd></div>)}</dl>
    <LabF24Crediti id={v.id} totale={m(v.totale)} oggi={oggi} pagatoConCrediti={v.pagatoVia === 'crediti'} puoiConfermare={v.puoiConfermareCrediti} />
  </div>
}
