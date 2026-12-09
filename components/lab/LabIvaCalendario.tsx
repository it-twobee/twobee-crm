import Link from '@/components/lab/LabLink'
import { TONO } from '@/components/lab/labTone'
import { IVA_STATI, type IvaRiepilogo } from '@/lib/lab-iva-riepilogo'
import { eur2 } from '@/lib/money'

export default function LabIvaCalendario({ r }: { r: IvaRiepilogo }) {
  const tile = (k: string, v: number, nota: string, tono: 'ok' | 'errore' | 'attenzione' | 'neutro') => <div className="rounded-xl border border-border bg-surface p-3"><dt className="text-2xs text-text-secondary">{k}</dt>
    <dd className={`mt-1 text-xl font-semibold tabular-nums ${tono === 'errore' && v > 0 ? 'text-error' : 'text-text-primary'}`}>{eur2(v)}</dd><p className="mt-1 text-2xs text-text-tertiary">{nota}</p></div>
  return <section aria-label="Calendario IVA" className="space-y-3 rounded-2xl border border-border bg-surface p-4">
    <div><h2 className="text-base font-semibold text-text-primary">IVA in breve</h2><p className="text-sm text-text-secondary">L’IVA si paga ogni trimestre con un F24: quella incassata sulle vendite, meno quella pagata sugli acquisti.</p></div>
    <dl className="grid grid-cols-2 gap-3 lg:grid-cols-5">
      {tile('Già versata', r.versata, 'Trimestri chiusi e pagati con un F24.', 'ok')}
      {tile('Scaduta, da versare', r.scadutaDaVersare, 'Trimestri chiusi con scadenza passata e nessun F24 pagato.', 'errore')}
      {tile('Da versare', r.daVersare, 'Trimestri chiusi la cui scadenza non è ancora arrivata.', 'attenzione')}
      {tile('Trimestre in corso (stima)', r.inCorsoStima, 'Non è un debito: cambia con ogni nuova fattura.', 'neutro')}
      {tile('A credito', r.aCredito, 'IVA sugli acquisti maggiore di quella sulle vendite.', 'ok')}
    </dl>
    {r.prossima && <p className="rounded-xl bg-surface-hover p-3 text-sm text-text-primary">Prossima scadenza: <strong>{r.prossima.scadenza}</strong> · {r.prossima.label} · {eur2(r.prossima.importo)}{r.prossima.giorni >= 0 ? ` · tra ${r.prossima.giorni} giorni` : ''}.</p>}
    <div className="overflow-x-auto rounded-xl border border-border"><table className="min-w-full divide-y divide-border text-sm"><caption className="sr-only">Storico dell’IVA per trimestre</caption>
      <thead><tr className="text-2xs text-text-secondary">{['Trimestre', 'Stato', 'Importo', 'Scadenza', 'Che cosa è successo', 'F24'].map((h, i) => <th key={h} scope="col" className={`whitespace-nowrap px-3 py-2 font-medium ${i === 2 ? 'text-right' : 'text-left'}`}>{h}</th>)}</tr></thead>
      <tbody className="divide-y divide-border">{r.righe.map(x => <tr key={x.key}>
        <td className="whitespace-nowrap px-3 py-2 text-text-primary"><Link className="text-gold-text underline" href={`/economics/iva?periodo=${x.key}`}>{x.label}</Link></td>
        <td className="whitespace-nowrap px-3 py-2"><span className={`rounded-full px-2 py-0.5 text-2xs font-semibold ${TONO[IVA_STATI[x.stato].tono]}`}>{IVA_STATI[x.stato].label}</span></td>
        <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums text-text-primary">{eur2(x.importo)}</td>
        <td className="whitespace-nowrap px-3 py-2 text-text-primary">{x.scadenza}</td>
        <td className="min-w-48 px-3 py-2 text-2xs text-text-secondary">{x.nota}</td>
        <td className="whitespace-nowrap px-3 py-2">{x.docIds.length ? x.docIds.map(id => <Link key={id} className="mr-2 text-gold-text underline" href={`/economics/risorse?vista=versamenti&f24=${encodeURIComponent(id)}`}>Apri</Link>) : <span className="text-2xs text-text-tertiary">nessuno</span>}</td></tr>)}</tbody></table></div>
    <p className="text-2xs text-text-tertiary">«Versata» vuol dire che una riga IVA di un F24 pagato copre quel trimestre. Se non risulta, può darsi che sia stata pagata con un F24 non ancora caricato: in quel caso caricalo da «Carica documenti».</p>
  </section>
}
