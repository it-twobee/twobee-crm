import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { chiSocial, caricaSocial } from '@/lib/social-ped-server'

type Riga = {
  id: string; project_id: string; planned_date: string; title: string; status: string; format: string; channels: string[]; caption: string | null
  links: { channel: string; url: string }[] | null; media: { id: string; name: string }[] | null
}

/* §508 — il calendario dei contenuti del §467, in sola lettura. Si legge con la
   sessione (vale la RLS di allora) e si taglia sul perimetro di oggi. Un
   contenuto di prima non è un PED consegnato, e non lo diventa. */
export async function ArchivioSocial({ base }: { base: '' | '/workspace' }) {
  const chi = await chiSocial()
  if (!chi) redirect(base || '/dashboard')
  const perimetro = await caricaSocial(chi)
  if (!perimetro.ok) redirect(`${base}/social`)
  const nomi = new Map(perimetro.dati.clienti.flatMap(c => c.brand.map(b => [b.id, `${c.nome} · ${b.nome}`] as const)))
  const { data, error } = nomi.size
    ? await (await createClient()).from('social_contents')
        .select('id, project_id, planned_date, title, status, format, channels, caption, links:social_content_links(channel, url), media:social_content_media(id, name)')
        .in('project_id', Array.from(nomi.keys())).order('planned_date', { ascending: false }).limit(1000)
    : { data: [], error: null }
  const righe = (data ?? []) as unknown as Riga[]
  return (
    <div className="space-y-4 p-4 sm:p-6">
      <Link href={`${base}/social`} className="text-sm font-semibold text-gold-text underline">← Social</Link>
      <div>
        <h1 className="font-heading text-2xl font-bold text-text-primary">Archivio dei contenuti</h1>
        <p className="text-sm text-text-secondary">Il calendario usato prima dei PED mensili. Sola lettura.{righe.length >= 1000 ? ' Mostrati i mille più recenti.' : ''}</p>
      </div>
      {error ? <p role="alert" className="text-sm text-warning">L’archivio non si legge in questo momento.</p>
        : !righe.length ? <p className="text-sm text-text-tertiary">Nessun contenuto archiviato nel tuo perimetro.</p> : (
          <ul className="divide-y divide-border rounded-2xl border border-border bg-surface">
            {righe.map(r => (
              <li key={r.id} className="space-y-1 px-4 py-3">
                <p className="text-sm font-semibold text-text-primary">{r.planned_date} · {r.title}</p>
                <p className="text-2xs text-text-tertiary">{nomi.get(r.project_id)} · {r.format} · {r.channels.join(', ')} · {r.status}</p>
                {r.caption && <p className="whitespace-pre-line break-words text-sm text-text-secondary">{r.caption}</p>}
                <p className="flex flex-wrap gap-3 text-2xs">
                  {r.links?.map(l => <a key={l.channel} href={l.url} target="_blank" rel="noopener noreferrer" className="text-gold-text underline">Post {l.channel}</a>)}
                  {r.media?.map(m => <a key={m.id} href={`/api/social/media/${m.id}`} target="_blank" rel="noopener noreferrer" className="break-all text-gold-text underline">{m.name}</a>)}
                </p>
              </li>
            ))}
          </ul>
        )}
    </div>
  )
}
