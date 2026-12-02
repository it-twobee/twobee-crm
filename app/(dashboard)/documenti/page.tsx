import { createClient } from '@/lib/supabase/server'
import { getViewer } from '@/lib/auth'
import { redirect } from 'next/navigation'
import { isMissingPortalSchema } from '@/lib/portal/model'
import { DocumentiClient } from '@/components/documenti/DocumentiClient'
import type { DocMaterial } from '@/components/documenti/DocumentiClient'

export const revalidate = 0

export default async function DocumentiPage() {
  const { user } = await getViewer()
  if (!user) redirect('/login')
  const supabase = await createClient()

  const [docsRes, clientsRes, materialsRes] = await Promise.all([
    supabase.from('documents').select(`
      id, name, file_url, file_type, created_at, client_id,
      uploader:profiles!documents_uploaded_by_fkey(id, full_name, avatar_url),
      client:clients(id, company_name)
    `).order('created_at', { ascending: false }).limit(500),
    supabase.from('clients').select('id, company_name, client_label').eq('workspace_hidden', false).order('company_name'),
    supabase.from('portal_materials')
      .select('id, client_id, project_id, name, mime, size, kind, path, source, uploaded_by, uploaded_by_name, created_at, archived_at')
      .is('deleted_at', null).order('created_at', { ascending: false }).limit(2000),
  ])

  // §398 — se la 250/251 non è applicata la pagina resta quella dei link Drive.
  /* Le aziende nascoste al team non compaiono qui per nessuno, admin compresi:
     elenco, file e conteggi escono dallo stesso insieme di aziende visibili. */
  const visibili = new Set((clientsRes.data ?? []).map(c => c.id as string))
  const materials = (isMissingPortalSchema(materialsRes.error) ? [] : (materialsRes.data ?? []))
    .filter(m => visibili.has(m.client_id as string))
  const documents = (docsRes.data ?? []).filter(d => !d.client_id || visibili.has(d.client_id as string))

  return (
    <DocumentiClient
      documents={documents as unknown as Parameters<typeof DocumentiClient>[0]['documents']}
      materials={materials as unknown as DocMaterial[]}
      clients={(clientsRes.data ?? []) as unknown as Parameters<typeof DocumentiClient>[0]['clients']}
    />
  )
}
