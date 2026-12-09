import { eur2 } from '@/lib/money'
import type { Scheda, Colonna } from '@/lib/lab-risorse-scheda'
import type { SaldoAssenze, VoceAssenza } from '@/lib/lab-assenze'
import { monthLabel } from '@/lib/pl'

const m = (n: number | null) => n == null ? 'n/d' : eur2(n)
const RIGHE: { key: keyof Colonna; label: string; aiuto: string; forte?: boolean }[] = [
  { key: 'costo', label: 'Costo per l’azienda', aiuto: 'Quanto ci costa in tutto: lordo + contributi nostri + INAIL + TFR.', forte: true },
  { key: 'lordo', label: 'Lordo', aiuto: 'Stipendio prima delle trattenute.' },
  { key: 'netto', label: 'Netto in busta', aiuto: 'Quello che arriva sul conto della persona.' },
  { key: 'irpef', label: 'IRPEF trattenuta', aiuto: 'Imposta sul reddito: la versiamo noi allo Stato con l’F24.' },
  { key: 'addizionali', label: 'Addizionali', aiuto: 'Imposte regionale e comunale, trattenute in busta.' },
  { key: 'contributiDip', label: 'Contributi a carico del dipendente', aiuto: 'Quota INPS trattenuta in busta.' },
  { key: 'contributiAzienda', label: 'Contributi a carico nostro', aiuto: 'Quota INPS che paghiamo noi, oltre allo stipendio. Se il cedolino non la porta si ricava dall’F24 del mese; se nemmeno quello la spiega, è n/d.' },
  { key: 'inail', label: 'INAIL', aiuto: 'Assicurazione infortuni, a carico nostro.' },
  { key: 'tredicesima', label: 'Tredicesima pagata', aiuto: 'Pagata a dicembre.' },
  { key: 'quattordicesima', label: 'Quattordicesima pagata', aiuto: 'Pagata a giugno.' },
  { key: 'tfr', label: 'TFR maturato', aiuto: 'Liquidazione che si accumula: non esce dal conto ora, ma è un debito.' },
]
const ore = (n: number | null) => n == null ? 'n/d' : `${n.toLocaleString('it-IT', { maximumFractionDigits: 2 })} h`
const gg = (n: number | null) => n == null ? 'n/d' : `${n.toLocaleString('it-IT', { maximumFractionDigits: 2 })} gg`

function Assenza({ titolo, v, fmt, nota }: { titolo: string; v: VoceAssenza; fmt: (n: number | null) => string; nota: string }) {
  return <div className="rounded-xl border border-border p-3"><h4 className="text-sm font-semibold text-text-primary">{titolo}</h4>
    <dl className="mt-1 grid grid-cols-2 gap-x-3 gap-y-1 text-2xs text-text-secondary">
      <dt>Diritto annuo</dt><dd className="text-right tabular-nums text-text-primary">{fmt(v.dirittoAnno)}</dd>
      <dt>Maturato a fine mese</dt><dd className="text-right tabular-nums text-text-primary">{fmt(v.maturato)}</dd>
      <dt>Goduto (cumulato)</dt><dd className="text-right tabular-nums text-text-primary">{fmt(v.goduto)}</dd>
      <dt>Già programmato</dt><dd className="text-right tabular-nums text-text-primary">{fmt(v.programmato)}</dd>
      <dt className="font-semibold text-text-primary">Residuo dell’anno</dt><dd className="text-right font-semibold tabular-nums text-text-primary">{fmt(v.residuo)}</dd>
    </dl><p className="mt-1 text-2xs text-text-tertiary">{nota}</p></div>
}

export default function LabSchedaRisorsa({ scheda, assenze, mese }: { scheda: Scheda; assenze: SaldoAssenze | null; mese: string }) {
  if (scheda.stato === 'non_dipendente') return null
  const a = mese.slice(0, 4)
  const mat = scheda.maturati
  return <section aria-label="Scheda costi" className="space-y-3 rounded-xl border border-border p-3">
    <h3 className="text-sm font-semibold text-text-primary">Quanto costa, quanto prende, quanto va allo Stato</h3>
    {scheda.nota && <p role="status" className="text-2xs text-warning">{scheda.nota}</p>}
    <div className="overflow-x-auto"><table className="min-w-full text-left text-sm"><thead><tr className="text-2xs text-text-secondary"><th scope="col" className="py-1 pr-3 font-medium">Voce</th><th scope="col" className="px-3 py-1 text-right font-medium">{monthLabel(mese)}</th><th scope="col" className="pl-3 py-1 text-right font-medium">Da gennaio {a}{scheda.anniCedolini ? ` (${scheda.anniCedolini} ${scheda.anniCedolini === 1 ? 'cedolino' : 'cedolini'})` : ''}</th></tr></thead>
      <tbody className="divide-y divide-border">{RIGHE.map(r => <tr key={r.key} title={r.aiuto} className={r.forte ? 'bg-surface-hover' : ''}>
        <th scope="row" className={`py-1.5 pr-3 text-sm ${r.forte ? 'font-semibold text-text-primary' : 'font-normal text-text-secondary'}`}>{r.label}<span className="block text-2xs font-normal text-text-tertiary">{r.aiuto}</span></th>
        <td className={`px-3 py-1.5 text-right tabular-nums ${r.forte ? 'font-semibold' : ''} text-text-primary`}>{m(scheda.mese[r.key] as number | null)}{r.key === 'costo' && scheda.mese.costoStimato ? <span className="block text-2xs font-normal text-warning">oneri stimati</span> : null}{r.key === 'contributiAzienda' && scheda.mese.oneriRicavati ? <span className="block text-2xs font-normal text-text-tertiary">ricavato dall’F24</span> : null}</td>
        <td className={`pl-3 py-1.5 text-right tabular-nums ${r.forte ? 'font-semibold' : ''} text-text-primary`}>{m(scheda.anno[r.key] as number | null)}{r.key === 'costo' && scheda.anno.costoStimato ? <span className="block text-2xs font-normal text-warning">oneri stimati</span> : null}{r.key === 'contributiAzienda' && scheda.anno.oneriRicavati ? <span className="block text-2xs font-normal text-text-tertiary">ricavato dall’F24</span> : null}</td></tr>)}</tbody></table></div>
    <div className="grid gap-3 md:grid-cols-2">
      <div className="rounded-xl border border-border p-3"><h4 className="text-sm font-semibold text-text-primary">Tredicesima, quattordicesima e TFR</h4>
        {mat ? <dl className="mt-1 grid grid-cols-2 gap-x-3 gap-y-1 text-2xs text-text-secondary">
          <dt>Tredicesima maturata</dt><dd className="text-right tabular-nums text-text-primary">{m(mat.tredicesima.maturato)}</dd>
          <dt>…già pagata</dt><dd className="text-right tabular-nums text-text-primary">{m(mat.tredicesima.pagato)}</dd>
          <dt>…resta da pagare{mat.tredicesima.esce ? ` (esce a ${monthLabel(mat.tredicesima.esce)})` : ''}</dt><dd className="text-right tabular-nums font-semibold text-text-primary">{m(mat.tredicesima.residuo)}</dd>
          {mat.quattordicesima && <><dt>Quattordicesima maturata</dt><dd className="text-right tabular-nums text-text-primary">{m(mat.quattordicesima.maturato)}</dd>
            <dt>…già pagata</dt><dd className="text-right tabular-nums text-text-primary">{m(mat.quattordicesima.pagato)}</dd>
            <dt>…resta da pagare{mat.quattordicesima.esce ? ` (esce a ${monthLabel(mat.quattordicesima.esce)})` : ''}</dt><dd className="text-right tabular-nums font-semibold text-text-primary">{m(mat.quattordicesima.residuo)}</dd></>}
        </dl> : <p className="mt-1 text-2xs text-text-secondary">Maturati n/d: mancano i parametri paghe del {a}.</p>}
        {scheda.tfr && <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 border-t border-border pt-2 text-2xs text-text-secondary">
          <dt>TFR accumulato in totale</dt><dd className="text-right tabular-nums text-text-primary">{m(scheda.tfr.maturatoTotale)}</dd>
          <dt>…ancora in azienda (debito)</dt><dd className="text-right tabular-nums font-semibold text-text-primary">{m(scheda.tfr.inAzienda)}</dd>
          <dt>…versato a un fondo</dt><dd className="text-right tabular-nums text-text-primary">{m(scheda.tfr.alFondo)}</dd>
          <dt>…già liquidato</dt><dd className="text-right tabular-nums text-text-primary">{m(scheda.tfr.liquidato)}</dd></dl>}
        <p className="mt-1 text-2xs text-text-tertiary">Il maturato è il rateo del contratto sui mesi in forza; il pagato viene dai cedolini. Sotto l’euro è arrotondamento.</p></div>
      {assenze ? <div className="grid gap-3">
        <Assenza titolo="Ferie" v={assenze.ferie} fmt={gg} nota="Giorni lavorativi (lun–ven) dalle richieste approvate nel tool." />
        <Assenza titolo="Permessi" v={assenze.permessi} fmt={ore} nota={`Ore: un permesso a giornata intera vale 8 ore.${assenze.inAttesa ? ` ${assenze.inAttesa} richieste ancora in attesa di approvazione, non contate.` : ''}`} />
      </div> : <div className="rounded-xl border border-border p-3"><h4 className="text-sm font-semibold text-text-primary">Ferie e permessi</h4><p className="mt-1 text-2xs text-text-secondary">n/d: la persona non ha un profilo collegato oppure le richieste non sono leggibili.</p></div>}
    </div>
  </section>
}
