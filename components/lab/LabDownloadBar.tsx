/* §563 — scarica quello che si sta guardando: i documenti della selezione in uno zip, l'elenco o la tabella in Excel.
   I link ripetono i filtri e l'ordine dell'indirizzo, così l'elenco scaricato è lo stesso che si vede. */
const btn = 'inline-flex min-h-11 items-center rounded-xl border border-border-interactive px-3 text-sm text-gold-text hover:bg-surface-hover'
export default function LabDownloadBar({ params, ambito, tabella, count }: { params: Record<string, string>; ambito: 'cedolini' | 'f24' | 'fatture' | 'iva' | 'tutto'; tabella?: string; count?: number }) {
  const href = (extra: Record<string, string>) => `/api/economics/risorse/archivio?${new URLSearchParams({ ...Object.fromEntries(Object.entries(params).filter(([, v]) => v)), ...extra })}`
  return <section aria-label="Scarica" className="flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-surface p-3">
    <span className="text-sm font-semibold text-text-primary">Scarica la selezione{count != null ? ` · ${count}` : ''}</span>
    <a className={btn} href={href({ ambito, formato: 'zip' })} download>Documenti originali (ZIP + indice)</a>
    <a className={btn} href={href({ ambito, formato: 'xlsx' })} download>Elenco documenti (Excel)</a>
    {tabella && <a className={btn} href={href({ tabella, formato: 'xlsx' })} download>Tabella (Excel)</a>}
    <p className="w-full text-2xs text-text-secondary">Lo zip contiene i file con i filtri e l’ordine scelti; un documento registrato ma senza file resta nell’indice, con il motivo. Il singolo documento si scarica dalla riga.</p>
  </section>
}
