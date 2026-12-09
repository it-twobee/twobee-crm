import Link from '@/components/lab/LabLink'
import { TONO } from '@/components/lab/labTone'
import type { Azione } from '@/lib/lab-risorse-azioni'

const GLOSSARIO: [string, string][] = [
  ['Lordo', 'Lo stipendio prima delle trattenute. È la base su cui si calcolano le tasse.'],
  ['Netto', 'Quello che il dipendente riceve davvero sul conto.'],
  ['Costo per l’azienda', 'Lordo + i contributi che paghiamo noi + INAIL + TFR. È sempre più alto del lordo.'],
  ['IRPEF e addizionali', 'Le imposte sullo stipendio: le trattiene l’azienda dalla busta e le versa allo Stato con l’F24.'],
  ['Contributi INPS', 'La pensione: una parte la paga il dipendente (trattenuta in busta), una parte noi.'],
  ['Tredicesima e quattordicesima', 'Mensilità in più: la tredicesima esce a dicembre, la quattordicesima a giugno. Maturano un po’ ogni mese.'],
  ['TFR', 'Una liquidazione che si accumula mese per mese e si paga solo quando il rapporto finisce. È un debito, non una spesa di oggi.'],
  ['F24', 'Il modello con cui si pagano allo Stato tasse e contributi. Si paga con un bonifico dal conto, oppure «compensando» con i crediti d’imposta.'],
  ['Crediti d’imposta', 'Soldi che lo Stato ci riconosce: invece di incassarli, li usiamo per pagare un F24 al posto del bonifico.'],
  ['Ritenuta d’acconto', 'Una quota che trattieni al professionista e versi allo Stato: lui riceve meno, ma l’imposta è già pagata.'],
]

export default function LabRisorseInBreve({ mese, azioni }: { mese: string; azioni: Azione[] }) {
  return <section aria-label="In breve" className="space-y-3 rounded-2xl border border-border bg-surface p-4">
    <div><h2 className="text-base font-semibold text-text-primary">Che cosa devo fare adesso · {mese}</h2>
      <p className="text-sm text-text-secondary">{azioni.length ? 'Le cose aperte, dalla più urgente. Ogni riga dice perché e porta dove si risolve.' : 'Niente di urgente: nessun F24 scaduto, nessuna IVA arretrata, nessun cedolino mancante.'}</p></div>
    {!!azioni.length && <ul className="space-y-2">{azioni.map(a => <li key={a.titolo} className="flex flex-col gap-2 rounded-xl border border-border p-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0"><p className="text-sm font-semibold text-text-primary"><span className={`mr-2 rounded-full px-2 py-0.5 text-2xs font-semibold ${TONO[a.tono]}`}>{a.tono === 'errore' ? 'Urgente' : a.tono === 'attenzione' ? 'Da controllare' : 'In arrivo'}</span>{a.titolo}</p>
        <p className="mt-1 text-2xs text-text-secondary">{a.testo}</p></div>
      <Link href={a.href} className="inline-flex min-h-11 shrink-0 items-center rounded-xl border border-border-interactive px-3 text-sm text-gold-text">{a.cta}</Link>
    </li>)}</ul>}
    <details className="rounded-xl bg-surface-hover p-3"><summary className="cursor-pointer text-sm text-gold-text">Cosa significano queste parole</summary>
      <dl className="mt-2 grid gap-2 sm:grid-cols-2">{GLOSSARIO.map(([t, d]) => <div key={t}><dt className="text-sm font-semibold text-text-primary">{t}</dt><dd className="text-2xs text-text-secondary">{d}</dd></div>)}</dl></details>
  </section>
}
