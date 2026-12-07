import { redirect } from 'next/navigation'
import { createAdminClient } from '@/lib/supabase/admin'
import { puoInvitareSales } from '@/lib/sales-guard'
import { InvitiCommercialeClient, type InvitoAperto } from '@/components/impostazioni/InvitiCommercialeClient'

export const revalidate = 0

/* §523 — gli inviti alle vendite, per chi li può fare: admin e manager vendite.
   Il gate è qui e nelle azioni (`requireSalesInvite`): la voce del menu non basta. */
export default async function InvitiVenditePage() {
  if (!(await puoInvitareSales())) redirect('/vendite')
  const { data } = await createAdminClient().from('invitations')
    .select('id, email, token, expires_at, vede_tutti_lead')
    .eq('app_role', 'commerciale').is('accepted_at', null).order('created_at', { ascending: false })
  // registrati dal link e in attesa: l'invito è accettato, l'account ancora inattivo
  const { data: accettati } = await createAdminClient().from('invitations')
    .select('id, email, vede_tutti_lead').eq('app_role', 'commerciale').not('accepted_at', 'is', null)
  const emails = (accettati ?? []).map(a => String(a.email).toLowerCase())
  const { data: inattivi } = emails.length
    ? await createAdminClient().from('profiles').select('email, full_name').eq('app_role', 'commerciale').eq('is_active', false).in('email', emails)
    : { data: [] }
  const nomi = new Map((inattivi ?? []).map(p => [String(p.email).toLowerCase(), (p.full_name as string | null) ?? '']))
  const richieste = (accettati ?? []).filter(a => nomi.has(String(a.email).toLowerCase()))
    .map(a => ({ id: a.id as string, email: a.email as string, nome: nomi.get(String(a.email).toLowerCase()) ?? '', vede_tutti_lead: a.vede_tutti_lead === true }))
  return (
    <div className="p-4 sm:p-6">
      <InvitiCommercialeClient inviti={(data ?? []) as InvitoAperto[]} richieste={richieste} />
    </div>
  )
}
