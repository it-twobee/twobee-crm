import { eur2 } from '@/lib/money'
import type { RecapVoce, RecapTasse } from '@/lib/lab-recap'

const m = (n: number | null) => n == null ? 'n/d' : eur2(n)
export default function LabRecap({ periodo, interni, esterni, tasse }: { periodo: string; interni: RecapVoce[]; esterni: { chiave: string; titolo: string; spiega: string; importo: number }[]; tasse: RecapTasse[] }) {
  return <section aria-label="Recap" className="space-y-3 rounded-2xl border border-border bg-surface p-4">
    <div><h2 className="text-base font-semibold text-text-primary">Recap · {periodo}</h2><p className="text-sm text-text-secondary">Tutti i totali per sottocategoria, nel periodo e con i filtri scelti qui sotto. «n/d» = dato non nel registro, non zero.</p></div>
    <div className="grid gap-3 lg:grid-cols-3">
      <div className="rounded-xl border border-border p-3"><h3 className="text-sm font-semibold text-text-primary">Dipendenti</h3><dl className="mt-1 divide-y divide-border">{interni.map(v => <div key={v.chiave} className="flex items-baseline justify-between gap-3 py-1.5" title={v.spiega}>
        <dt className="min-w-0 text-2xs text-text-secondary">{v.titolo}{v.mancanti ? <span className="block text-text-tertiary">manca in {v.mancanti} cedolini</span> : null}</dt><dd className="shrink-0 text-sm tabular-nums text-text-primary">{m(v.importo)}</dd></div>)}</dl></div>
      <div className="rounded-xl border border-border p-3"><h3 className="text-sm font-semibold text-text-primary">Professionisti</h3><dl className="mt-1 divide-y divide-border">{esterni.map(v => <div key={v.chiave} className="flex items-baseline justify-between gap-3 py-1.5" title={v.spiega}>
        <dt className="text-2xs text-text-secondary">{v.titolo}</dt><dd className="shrink-0 text-sm tabular-nums text-text-primary">{eur2(v.importo)}</dd></div>)}</dl></div>
      <div className="rounded-xl border border-border p-3"><h3 className="text-sm font-semibold text-text-primary">Tasse e contributi (F24 del personale)</h3>
        <table className="mt-1 w-full text-left"><thead><tr className="text-2xs text-text-secondary"><th scope="col" className="py-1 font-medium">Voce</th><th scope="col" className="py-1 text-right font-medium">Dovuto</th><th scope="col" className="py-1 text-right font-medium">Versato</th><th scope="col" className="py-1 text-right font-medium">Da versare</th></tr></thead>
          <tbody className="divide-y divide-border">{tasse.map(v => <tr key={v.chiave}><th scope="row" className="py-1.5 text-2xs font-normal text-text-secondary">{v.titolo}</th>{[v.dovuto, v.versato, v.daVersare].map((x, i) => <td key={i} className="py-1.5 text-right text-sm tabular-nums text-text-primary">{m(x)}</td>)}</tr>)}</tbody></table></div>
    </div>
  </section>
}
