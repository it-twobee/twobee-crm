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
  return (
    <div className="p-4 sm:p-6">
      <InvitiCommercialeClient inviti={(data ?? []) as InvitoAperto[]} />
    </div>
  )
}
