'use client'

import { useMemo, useState } from 'react'
import {
  ChevronLeft, Eye, ExternalLink, FileText, Folder, FolderOpen, Search, Users, X,
} from 'lucide-react'
import { formatDate } from '@/lib/utils'
import { isDriveUrl, driveKind, DRIVE_KIND_LABEL } from '@/lib/drive'
import { DriveEmbed } from '@/components/shared/DriveEmbed'
import { ClientFileArea } from '@/components/shared/file-area/ClientFileArea'
import type { ClientMaterial } from '@/lib/portal/explorer'
import type { Profile } from '@/lib/types/database'
import { VoceSezione } from '@/components/workspace/VoceSezione'
import { isLost } from '@/lib/clients'
import type { ClientLabel } from '@/lib/types/database'
import type { Sezione } from '@/lib/task-mood'

/* §398 — L'archivio comune è l'**area file di un cliente** vista da noi: quello
   che ha caricato lui e quello che abbiamo caricato noi, nello stesso posto e
   con il confine dichiarato. Il cliente non vede mai il gruppo «Nostri»: non
   perché la pagina lo nasconda, ma perché la sua policy non gliene passa le
   righe. I link Drive restano quello che erano, collegamenti esterni.
   §403 — l'area è lo stesso componente della scheda cliente. */

interface DocItem {
  id: string; name: string; file_url: string; file_type: string | null
  created_at: string; client_id: string | null
  uploader: Pick<Profile, 'id' | 'full_name' | 'avatar_url'> | null
  client: { id: string; company_name: string } | null
}
export type DocMaterial = ClientMaterial

export function DocumentiClient({ documents, materials, clients, voce }: {
  /** §351 — la riga sotto il titolo, **solo** nel portale operativo. */
  voce?: Sezione
  documents: DocItem[]
  /** Per l'elenco delle aziende e la ricerca fra aziende: dentro, l'area carica da sé i suoi (§416). */
  materials: DocMaterial[]
  clients: { id: string; company_name: string; client_label?: ClientLabel | null }[]
}) {
  /* §520 — due colonne: le aziende a sinistra, l'area dell'azienda scelta a
     destra. Prima erano tutte in fila a fisarmonica e per un file si scorreva
     l'intero elenco; qui si sceglie l'azienda e si lavora solo lì. Su schermo
     stretto sono due schermate: elenco, poi azienda con il tasto per tornare. */
  const [search, setSearch] = useState('')
  const [solo, setSolo] = useState<'tutti' | 'con_file'>('tutti')
  const [ordine, setOrdine] = useState<'nome' | 'recenti' | 'file'>('nome')
  const [showArchived, setShowArchived] = useState(false)
  const [scelta, setScelta] = useState<string | null>(null)
  const [preview, setPreview] = useState<DocItem | null>(null)

  const q = search.trim().toLowerCase()
  const matches = (text: string) => text.toLowerCase().includes(q)

  const rows = useMemo(() => {
    const ids = new Set<string>([...materials.map(m => m.client_id), ...documents.map(d => d.client_id ?? 'senza')])
    /* §478 — ogni azienda ha la sua cartella, anche vuota; i persi senza file
       restano fuori, e con la ricerca un'azienda compare anche per nome. */
    clients.forEach(c => { if (q ? matches(c.company_name) : !isLost(c)) ids.add(c.id) })
    return Array.from(ids).map(id => {
      const label = clients.find(c => c.id === id)?.company_name
        ?? documents.find(d => d.client_id === id)?.client?.company_name ?? 'Senza cliente'
      const mine = materials.filter(m => m.client_id === id && (showArchived || !m.archived_at))
      const drive = documents.filter(d => (d.client_id ?? 'senza') === id)
      const found = q ? mine.filter(m => matches(m.name) || matches(m.path ?? '')).length + drive.filter(d => matches(d.name)).length : 0
      const ultimo = [...mine.map(m => m.created_at), ...drive.map(d => d.created_at)].sort().at(-1) ?? ''
      return { id, label, files: mine.length, drive: drive.length, found, ultimo, lost: !!clients.find(c => c.id === id && isLost(c)) }
    })
      .filter(r => !q || matches(r.label) || r.found > 0)
      .filter(r => solo === 'tutti' || r.files + r.drive > 0)
      .sort((a, b) => (a.id === 'senza' ? 1 : b.id === 'senza' ? -1
        : ordine === 'recenti' ? b.ultimo.localeCompare(a.ultimo) || a.label.localeCompare(b.label, 'it')
        : ordine === 'file' ? (b.files + b.drive) - (a.files + a.drive) || a.label.localeCompare(b.label, 'it')
        : a.label.localeCompare(b.label, 'it')))
  }, [materials, documents, clients, q, solo, showArchived, ordine]) // eslint-disable-line react-hooks/exhaustive-deps

  const attiva = rows.find(r => r.id === scelta) ?? null
  /* i caricati di recente: solo da aziende che compaiono in elenco, quindi mai da quelle nascoste al team */
  const visibiliId = new Set(rows.map(r => r.id))
  const recenti = useMemo(() => [
    ...materials.filter(m => !m.archived_at && visibiliId.has(m.client_id)).map(m => ({ chiave: `m${m.id}`, nome: m.name, clienteId: m.client_id, data: m.created_at })),
    ...documents.filter(d => visibiliId.has(d.client_id ?? 'senza')).map(d => ({ chiave: `d${d.id}`, nome: d.name, clienteId: d.client_id ?? 'senza', data: d.created_at })),
  ].sort((a, b) => b.data.localeCompare(a.data)).slice(0, 10)
    .map(r => ({ ...r, azienda: rows.find(x => x.id === r.clienteId)?.label ?? '' })), [materials, documents, rows]) // eslint-disable-line react-hooks/exhaustive-deps
  const driveDi = (id: string) => documents.filter(d => (d.client_id ?? 'senza') === id && (!q || matches(d.name) || matches(d.client?.company_name ?? '')))
  const totFile = materials.length, totDrive = documents.length

  return (
    <div className="min-h-full">
      <div className="sticky top-0 z-20 border-b border-border bg-background px-4 py-4 sm:px-6">
        <h1 className="font-heading text-2xl font-black text-text-primary sm:text-3xl">Documenti</h1>
        {voce && <VoceSezione sezione={voce} />}
        <p className="mt-0.5 text-xs text-text-secondary">{totFile} file · {totDrive} link Drive · {clients.length} aziende</p>
      </div>

      <div className="grid grid-cols-1 gap-4 p-4 sm:p-6 lg:grid-cols-[20rem_minmax(0,1fr)]">
        <aside className={`${attiva ? 'hidden lg:block' : ''} space-y-3`} aria-label="Aziende">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-secondary" aria-hidden="true" />
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Cerca azienda o file…" aria-label="Cerca azienda o file"
              className="w-full rounded-xl border border-border-interactive bg-background py-2.5 pl-9 pr-3 text-sm text-text-primary placeholder:text-text-tertiary focus:border-gold focus:outline-none" />
          </div>
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtro">
            {([['tutti', 'Tutte'], ['con_file', 'Con file']] as const).map(([k, n]) => (
              <button key={k} type="button" aria-pressed={solo === k} onClick={() => setSolo(k)}
                className={`rounded-xl border px-3 py-1.5 text-xs font-semibold ${solo === k ? 'border-gold bg-gold-dim text-gold-text' : 'border-border text-text-secondary hover:bg-surface-hover'}`}>{n}</button>
            ))}
            <select value={ordine} onChange={e => setOrdine(e.target.value as 'nome' | 'recenti' | 'file')} aria-label="Ordina le aziende"
              className="rounded-xl border border-border bg-background px-2 py-1.5 text-xs text-text-primary">
              <option value="nome">Per nome</option><option value="recenti">Ultimo caricamento</option><option value="file">Più file</option>
            </select>
            <label className="ml-auto flex cursor-pointer items-center gap-1.5 text-xs text-text-secondary">
              <input type="checkbox" checked={showArchived} onChange={e => setShowArchived(e.target.checked)} className="accent-gold" />Archiviati
            </label>
          </div>
          {!rows.length ? (
            <p className="rounded-xl border border-dashed border-border px-3 py-8 text-center text-sm text-text-secondary">Nessuna azienda corrisponde.</p>
          ) : (
            <ul className="max-h-[calc(100vh-18rem)] space-y-1 overflow-y-auto pr-1">
              {rows.map(r => (
                <li key={r.id}>
                  <button type="button" onClick={() => setScelta(r.id)} aria-current={r.id === scelta ? 'true' : undefined}
                    className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left transition-colors ${r.id === scelta ? 'bg-gold-dim' : 'hover:bg-surface-hover'}`}>
                    <Users className={`h-4 w-4 shrink-0 ${r.id === scelta ? 'text-gold-text' : 'text-text-tertiary'}`} aria-hidden="true" />
                    <span className={`min-w-0 flex-1 truncate text-sm ${r.id === scelta ? 'font-bold text-text-primary' : 'font-semibold text-text-primary'} ${r.lost ? 'opacity-60' : ''}`}>{r.label}</span>
                    {q && r.found > 0 && <span className="shrink-0 rounded-full bg-gold px-1.5 text-2xs font-bold text-on-gold">{r.found}</span>}
                    <span className="shrink-0 text-2xs tabular-nums text-text-tertiary">{r.files + r.drive || ''}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </aside>

        <section className={`${attiva ? '' : 'hidden lg:block'} min-w-0`} aria-label="Area dell'azienda">
          {!attiva ? (
            <div className="space-y-4">
              <div className="rounded-2xl border border-dashed border-border py-10 text-center">
                <FolderOpen className="mx-auto mb-3 h-10 w-10 text-text-secondary" aria-hidden="true" />
                <p className="text-text-secondary">Scegli un’azienda per vedere e caricare i suoi file.</p>
              </div>
              {recenti.length > 0 && (
                <section aria-label="Caricati di recente" className="rounded-2xl border border-border bg-surface p-4">
                  <h2 className="mb-2 text-xs font-bold uppercase tracking-wide text-text-secondary">Caricati di recente</h2>
                  <ul className="divide-y divide-border">
                    {recenti.map(r => (
                      <li key={r.chiave}>
                        <button type="button" onClick={() => setScelta(r.clienteId)} className="flex w-full items-center gap-2.5 py-2 text-left hover:bg-surface-hover">
                          <FileText className="h-4 w-4 shrink-0 text-info" aria-hidden="true" />
                          <span className="min-w-0 flex-1"><span className="block truncate text-sm text-text-primary">{r.nome}</span><span className="block truncate text-2xs text-text-tertiary">{r.azienda}</span></span>
                          <span className="shrink-0 text-2xs text-text-tertiary">{formatDate(r.data)}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
          ) : (
            <div className="space-y-5 rounded-2xl border border-border bg-surface p-4 sm:p-5">
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => setScelta(null)} aria-label="Torna alle aziende" className="rounded-lg p-1.5 text-text-secondary hover:bg-surface-hover lg:hidden">
                  <ChevronLeft className="h-5 w-5" aria-hidden="true" />
                </button>
                <h2 className="min-w-0 flex-1 truncate font-heading text-xl font-bold text-text-primary">{attiva.label}</h2>
                <span className="shrink-0 text-xs text-text-tertiary">{attiva.files} file · {attiva.drive} Drive</span>
              </div>
              {attiva.id === 'senza'
                ? <p className="text-2xs text-text-tertiary">Documenti senza cliente: non hanno un’area dove caricare.</p>
                : <ClientFileArea key={attiva.id} clientId={attiva.id} />}
              {driveDi(attiva.id).length > 0 && (
                <section>
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-text-secondary">Link Drive</h3>
                  <div className="mt-2 space-y-1">
                    {driveDi(attiva.id).map(doc => <DriveRow key={doc.id} doc={doc} onPreview={() => setPreview(doc)} />)}
                  </div>
                </section>
              )}
            </div>
          )}
        </section>
      </div>

      {preview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-scrim p-4"
          onClick={e => { if (e.target === e.currentTarget) setPreview(null) }}>
          <div className="w-full max-w-4xl">
            <div className="mb-2 flex items-center justify-between">
              <p className="truncate text-sm font-bold text-text-primary">
                {preview.client?.company_name}<span className="text-text-tertiary"> / </span>{preview.name}
              </p>
              <button onClick={() => setPreview(null)} aria-label="Chiudi anteprima"
                className="text-text-secondary hover:text-text-primary"><X className="h-5 w-5" aria-hidden="true" /></button>
            </div>
            <DriveEmbed url={preview.file_url} title={preview.name} height={600} />
          </div>
        </div>
      )}
    </div>
  )
}

function DriveRow({ doc, onPreview }: { doc: DocItem; onPreview: () => void }) {
  const drive = isDriveUrl(doc.file_url)
  const kind = drive ? driveKind(doc.file_url) : null
  return (
    <div className="flex items-center gap-2.5 px-2 py-1.5 rounded-lg hover:bg-surface-hover transition-colors">
      {drive && kind === 'folder'
        ? <Folder className="w-4 h-4 text-gold-text shrink-0" aria-hidden="true" />
        : <FileText className="w-4 h-4 text-info shrink-0" aria-hidden="true" />}
      <div className="flex-1 min-w-0">
        <p className="text-sm text-text-primary truncate">{doc.name}</p>
        <p className="text-2xs text-text-tertiary">
          {drive && kind ? DRIVE_KIND_LABEL[kind] : 'File storico (non Drive)'} · {formatDate(doc.created_at)}
        </p>
      </div>
      {drive && <button onClick={onPreview} className="flex items-center gap-1 text-2xs text-text-secondary hover:text-gold-text shrink-0">
        <Eye className="w-3.5 h-3.5" aria-hidden="true" /> Anteprima
      </button>}
      <a href={doc.file_url} target="_blank" rel="noopener noreferrer"
        className="flex items-center gap-1 text-2xs text-text-secondary hover:text-gold-text shrink-0">
        <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />{drive ? 'Apri in Drive' : 'Apri'}
      </a>
    </div>
  )
}
