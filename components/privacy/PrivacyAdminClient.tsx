'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { AlertTriangle, CheckCircle2, FileText, Plus, Sparkles, Trash2 } from 'lucide-react'
import { salvaBozzaPrivacy, pubblicaPrivacy } from '@/app/actions/privacy'
import { generaBozza, problemiDati, type Consenso, type DatiPrivacy } from '@/lib/privacy'

export type VersioneRiga = { version: number; informativa: string; consensi: Consenso[]; dati: DatiPrivacy; published_at: string | null; created_at: string; accettate: number }

const campo = 'w-full rounded-lg border border-border-interactive bg-background px-3 py-2 text-sm text-text-primary'

/* fuori dal componente: definiti dentro, ogni lettera li ricreava e il campo perdeva il fuoco */
function Testo({ dati, aggiorna, k, label, tipo = 'text', aiuto }: {
  dati: DatiPrivacy; aggiorna: <K extends keyof DatiPrivacy>(k: K, v: DatiPrivacy[K]) => void
  k: keyof DatiPrivacy; label: string; tipo?: string; aiuto?: string
}) {
  return (
    <label className="block text-xs font-semibold text-text-secondary">{label}
      <input type={tipo} value={String(dati[k])} onChange={e => aggiorna(k, (tipo === 'number' ? Number(e.target.value) : e.target.value) as never)} className={`${campo} mt-1`} />
      {aiuto && <span className="mt-0.5 block text-2xs font-normal text-text-tertiary">{aiuto}</span>}
    </label>
  )
}

function Spunta({ dati, aggiorna, k, label }: {
  dati: DatiPrivacy; aggiorna: <K extends keyof DatiPrivacy>(k: K, v: DatiPrivacy[K]) => void
  k: 'usaGoogle' | 'usaAi' | 'monitoraUso' | 'doppioCodice'; label: string
}) {
  return <label className="flex cursor-pointer items-start gap-2 text-sm text-text-primary"><input type="checkbox" checked={dati[k]} onChange={e => aggiorna(k, e.target.checked)} className="mt-0.5 accent-gold" />{label}</label>
}

export function PrivacyAdminClient({ versioni, attivi, manca, datiIniziali }: { versioni: VersioneRiga[]; attivi: number; manca: boolean; datiIniziali: DatiPrivacy }) {
  const router = useRouter()
  const [dati, setDati] = useState<DatiPrivacy>(datiIniziali)
  const [informativa, setInformativa] = useState('')
  const [consensi, setConsensi] = useState<Consenso[]>([])
  const [pending, start] = useTransition()
  const mancano = problemiDati(dati)
  const inVigore = versioni.find(v => v.published_at)
  const aggiorna = <K extends keyof DatiPrivacy>(k: K, v: DatiPrivacy[K]) => setDati(d => ({ ...d, [k]: v }))

  const genera = () => {
    if (mancano.length) { toast.error(`Mancano ${mancano.join(', ')}`); return }
    const b = generaBozza(dati)
    setInformativa(b.informativa); setConsensi(b.consensi)
    toast.success('Bozza generata: leggila e correggila prima di salvarla')
  }
  const salva = () => start(async () => {
    const r = await salvaBozzaPrivacy({ informativa, consensi, dati })
    if (!r.ok) { toast.error(r.error); return }
    toast.success(`Bozza salvata come versione ${r.version}`); setInformativa(''); setConsensi([]); router.refresh()
  })
  const pubblica = (v: number) => {
    if (!confirm(`Pubblicare la versione ${v}? Al prossimo accesso tutti dovranno accettarla di nuovo.`)) return
    start(async () => { const r = await pubblicaPrivacy(v); if (!r.ok) toast.error(r.error); else { toast.success(`Versione ${v} pubblicata`); router.refresh() } })
  }
  return (
    <div className="mx-auto max-w-4xl space-y-6 p-4 sm:p-6">
      <header>
        <h1 className="font-heading text-2xl font-black text-text-primary sm:text-3xl">Privacy e consensi</h1>
        <p className="mt-1 text-sm text-text-secondary">Genera l’informativa, pubblicala, e ognuno la accetta al prossimo accesso. Resta registrato chi ha accettato e quando.</p>
      </header>

      {manca && <p role="alert" className="rounded-xl border border-warning/40 bg-warning-dim px-3 py-2 text-sm text-text-primary">Da attivare: manca la migration sul database.</p>}

      <p className="flex items-start gap-2 rounded-xl border border-warning/40 bg-warning-dim px-3 py-2.5 text-sm text-text-primary">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
        <span>Il generatore scrive una <strong>bozza</strong>, non una consulenza legale. Falla rivedere da chi segue la privacy dell’azienda prima di pubblicarla. Se registri l’uso del gestionale (accessi, tempo di utilizzo), chiedi anche al consulente del lavoro: tocca l’art. 4 dello Statuto dei lavoratori.</span>
      </p>

      <section className="space-y-3 rounded-2xl border border-border bg-surface p-4 sm:p-5">
        <h2 className="flex items-center gap-2 font-heading text-base font-bold text-text-primary"><span className="flex h-6 w-6 items-center justify-center rounded-full bg-gold text-2xs font-black text-on-gold">1</span>I dati dell’azienda</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <Testo dati={dati} aggiorna={aggiorna} k="ragioneSociale" label="Ragione sociale" />
          <Testo dati={dati} aggiorna={aggiorna} k="partitaIva" label="Partita IVA" aiuto="11 cifre" />
          <div className="sm:col-span-2"><Testo dati={dati} aggiorna={aggiorna} k="indirizzo" label="Sede legale" aiuto="Via, numero, CAP e città" /></div>
          <Testo dati={dati} aggiorna={aggiorna} k="emailPrivacy" label="Email a cui scrivere per la privacy" tipo="email" />
          <Testo dati={dati} aggiorna={aggiorna} k="dpo" label="DPO (se c’è)" aiuto="Lascia vuoto se non è stato nominato" />
          <Testo dati={dati} aggiorna={aggiorna} k="conservazioneMesi" label="Mesi di conservazione dei dati di accesso" tipo="number" />
          <Testo dati={dati} aggiorna={aggiorna} k="conservazioneUsoMesi" label="Mesi di conservazione dell’utilizzo" tipo="number" aiuto="Solo se registri l’uso del gestionale" />
        </div>
        <div className="space-y-2 pt-1">
          <p className="text-xs font-semibold text-text-secondary">Cosa fa il gestionale</p>
          <Spunta dati={dati} aggiorna={aggiorna} k="usaGoogle" label="Si può collegare il calendario Google" />
          <Spunta dati={dati} aggiorna={aggiorna} k="usaAi" label="C’è l’assistente con intelligenza artificiale" />
          <Spunta dati={dati} aggiorna={aggiorna} k="monitoraUso" label="Registra gli accessi e il tempo di utilizzo" />
          <Spunta dati={dati} aggiorna={aggiorna} k="doppioCodice" label="Richiede un codice di verifica a due passaggi" />
        </div>
        <button type="button" onClick={genera} className="flex items-center gap-2 rounded-xl bg-gold px-4 py-2 text-sm font-bold text-on-gold"><Sparkles className="h-4 w-4" aria-hidden="true" />Genera la bozza</button>
        {mancano.length > 0 && <p className="text-2xs text-text-tertiary">Per generarla servono: {mancano.join(', ')}.</p>}
      </section>

      {informativa && (
        <section className="space-y-3 rounded-2xl border border-gold/40 bg-surface p-4 sm:p-5">
          <h2 className="flex items-center gap-2 font-heading text-base font-bold text-text-primary"><span className="flex h-6 w-6 items-center justify-center rounded-full bg-gold text-2xs font-black text-on-gold">2</span>Leggi e correggi</h2>
          <label className="block text-xs font-semibold text-text-secondary">Informativa
            <textarea value={informativa} onChange={e => setInformativa(e.target.value)} rows={22} className={`${campo} mt-1 font-mono text-xs leading-relaxed`} />
          </label>
          <div className="space-y-2">
            <p className="text-xs font-semibold text-text-secondary">Le caselle che si spuntano all’accesso</p>
            {consensi.map((c, i) => (
              <div key={c.key} className="flex items-start gap-2">
                <textarea value={c.label} rows={2} aria-label={`Testo del consenso ${i + 1}`} onChange={e => setConsensi(cs => cs.map((x, j) => j === i ? { ...x, label: e.target.value } : x))} className={`${campo} flex-1`} />
                <label className="mt-2 flex items-center gap-1 text-2xs font-semibold text-text-secondary"><input type="checkbox" checked={c.obbligatorio} onChange={e => setConsensi(cs => cs.map((x, j) => j === i ? { ...x, obbligatorio: e.target.checked } : x))} className="accent-gold" />Obbligatorio</label>
                {c.key !== 'privacy' && <button type="button" onClick={() => setConsensi(cs => cs.filter((_, j) => j !== i))} aria-label="Togli il consenso" className="mt-2 text-text-tertiary hover:text-error"><Trash2 className="h-4 w-4" /></button>}
              </div>
            ))}
            <button type="button" disabled={consensi.length >= 10} onClick={() => setConsensi(cs => [...cs, { key: `extra${cs.length + 1}`, label: '', obbligatorio: false }])} className="flex items-center gap-1 text-xs font-semibold text-text-secondary hover:text-gold-text"><Plus className="h-3.5 w-3.5" />Aggiungi un consenso</button>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={pending || consensi.some(c => !c.label.trim())} onClick={salva} className="rounded-xl bg-gold px-4 py-2 text-sm font-bold text-on-gold disabled:opacity-40">Salva come bozza</button>
            <button type="button" onClick={() => { setInformativa(''); setConsensi([]) }} className="rounded-xl border border-border px-4 py-2 text-sm font-semibold text-text-secondary hover:bg-surface-hover">Scarta</button>
          </div>
        </section>
      )}

      <section className="space-y-2">
        <h2 className="font-heading text-base font-bold text-text-primary">Versioni</h2>
        {!versioni.length && <p className="rounded-xl border border-dashed border-border py-8 text-center text-sm text-text-secondary">Nessuna versione ancora. Genera la prima bozza qui sopra.</p>}
        {versioni.map(v => (
          <article key={v.version} className="space-y-2 rounded-xl border border-border bg-surface p-3">
            <div className="flex flex-wrap items-center gap-2">
              <FileText className="h-4 w-4 text-gold-text" aria-hidden="true" />
              <strong className="text-sm text-text-primary">Versione {v.version}</strong>
              {v.published_at
                ? <span className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-2xs font-semibold ${inVigore?.version === v.version ? 'bg-success-dim text-success' : 'bg-surface-active text-text-tertiary'}`}><CheckCircle2 className="h-3 w-3" aria-hidden="true" />{inVigore?.version === v.version ? 'In vigore' : 'Sostituita'} · {new Date(v.published_at).toLocaleDateString('it-IT')}</span>
                : <span className="rounded-full bg-warning-dim px-2 py-0.5 text-2xs font-semibold text-warning">Bozza</span>}
              {v.published_at && <span className="text-2xs text-text-secondary">{v.accettate} su {attivi} hanno accettato</span>}
              {!v.published_at && <button type="button" disabled={pending} onClick={() => pubblica(v.version)} className="ml-auto rounded-lg bg-gold px-3 py-1.5 text-xs font-bold text-on-gold disabled:opacity-40">Pubblica</button>}
            </div>
            <details className="text-xs text-text-secondary"><summary className="cursor-pointer font-semibold">Leggi il testo</summary>
              <p className="mt-2 max-h-72 overflow-y-auto whitespace-pre-line rounded-lg bg-background p-3 text-text-primary">{v.informativa}</p>
            </details>
          </article>
        ))}
      </section>
    </div>
  )
}
