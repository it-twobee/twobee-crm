import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { isStorageUuid } from './access'

/* L'area file dei clienti per l'account «solo Social». Il database gli chiude
   ogni tabella (migration 287), quindi qui si legge col service role e il
   permesso è scritto: il cliente è assegnato a lui e non è nascosto al team.
   **Legge** i file del team di quel cliente e i propri; **modifica** soltanto
   quello che ha caricato o creato lui. Lo spazio del cliente resta chiuso.
   Ruolo e assegnazione si rileggono a ogni richiesta. */

/** filtro PostgREST dei file che può leggere: lo spazio del team e i propri */
export const leggibiliSocial = (userId: string) => `source.eq.team,uploaded_by.eq.${userId}`

export async function socialHaCliente(userId: string, clientId: string): Promise<boolean> {
  if (!isStorageUuid(clientId)) return false
  const db = createAdminClient()
  const [assegnato, cliente] = await Promise.all([
    db.from('social_assignments').select('client_id').eq('client_id', clientId).eq('smm_id', userId).maybeSingle(),
    db.from('clients').select('id').eq('id', clientId).eq('workspace_hidden', false).maybeSingle(),
  ])
  return !assegnato.error && !!assegnato.data && !cliente.error && !!cliente.data
}

/** I clienti assegnati e visibili al team, per il selettore. */
export async function socialClienti(userId: string): Promise<{ id: string; company_name: string }[]> {
  const db = createAdminClient()
  const { data: a } = await db.from('social_assignments').select('client_id').eq('smm_id', userId)
  const ids = (a ?? []).map(r => r.client_id as string)
  if (!ids.length) return []
  const { data } = await db.from('clients').select('id, company_name, display_name').in('id', ids).eq('workspace_hidden', false).order('company_name')
  return (data ?? []).map(c => ({ id: c.id as string, company_name: ((c.display_name as string | null) || c.company_name) as string }))
}

/** Un file da leggere (scaricare, miniatura): del team o suo, e il cliente è ancora suo. */
export async function socialMateriale(userId: string, id: string) {
  if (!isStorageUuid(id)) return null
  const { data, error } = await createAdminClient().from('portal_materials')
    .select('id, client_id, name, mime, size, storage_key, uploaded_by')
    .eq('id', id).or(leggibiliSocial(userId)).is('deleted_at', null).maybeSingle()
  if (error || !data) return null
  return await socialHaCliente(userId, data.client_id as string) ? data : null
}

/** Una cartella si sposta o si toglie solo se è sua: l'ha creata lui, o ci sono soltanto file suoi. Dentro non deve esserci niente di altri. */
export async function socialCartellaSua(userId: string, clientId: string, path: string): Promise<boolean> {
  const db = createAdminClient()
  const { data: files, error } = await db.from('portal_materials').select('uploaded_by, path')
    .eq('client_id', clientId).is('deleted_at', null).limit(5000)
  if (error) return false
  const dentro = (files ?? []).filter(f => f.path === path || String(f.path ?? '').startsWith(`${path}/`))
  if (dentro.some(f => f.uploaded_by !== userId)) return false
  const { data: riga } = await db.from('portal_material_folders').select('created_by').eq('client_id', clientId).eq('path', path)
  const righe = riga ?? []
  if (righe.some(r => r.created_by !== userId)) return false
  return dentro.length > 0 || righe.length > 0
}
