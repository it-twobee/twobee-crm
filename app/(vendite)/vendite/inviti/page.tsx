import { redirect } from 'next/navigation'
import { createAdminClient } from '@/lib/supabase/admin'
import { puoConfigurareSales, puoInvitareSales } from '@/lib/sales-guard'
import { AccessoCommercialeClient, type PersonaAccesso } from '@/components/impostazioni/AccessoCommercialeClient'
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
  /* l'admin gestisce da qui anche chi è già dentro: permessi, perimetro dei lead e accesso.
     Le richieste in attesa stanno sopra e non si ripetono nell'elenco. */
  let persone: PersonaAccesso[] = []
  const admin = await puoConfigurareSales()
  if (admin) {
    const db = createAdminClient()
    const [{ data: profili }, { data: grant }] = await Promise.all([
      db.from('profiles').select('id, email, full_name, app_role, is_active').eq('app_role', 'commerciale').order('full_name'),
      db.from('profile_permissions').select('profile_id, permission').in('permission', ['can_view_deals', 'can_view_all_deals', 'is_sales_manager']).eq('granted', true),
    ])
    const concessi = (grant ?? []) as { profile_id: string; permission: string }[]
    const ha = (id: string, perm: string) => concessi.some(g => g.profile_id === id && g.permission === perm)
    persone = ((profili ?? []) as { id: string; email: string | null; full_name: string | null; app_role: 'commerciale'; is_active: boolean | null }[])
      .filter(p => !(p.is_active === false && nomi.has(String(p.email).toLowerCase())))
      .map(p => ({ id: p.id, nome: p.full_name || p.email || 'Senza nome', ruolo: p.app_role, attivo: p.is_active !== false,
        abilitato: ha(p.id, 'can_view_deals'), tutti: ha(p.id, 'can_view_all_deals'), manager: ha(p.id, 'is_sales_manager') }))
  }
  return (
    <div className="space-y-10 p-4 sm:p-6">
      <InvitiCommercialeClient inviti={(data ?? []) as InvitoAperto[]} richieste={richieste} />
      {admin && <AccessoCommercialeClient persone={persone} titolo="Persone invitate e permessi" conAccesso />}
    </div>
  )
}
