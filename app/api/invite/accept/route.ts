import { createAdminClient } from '@/lib/supabase/admin'
import { coarseRole, isSalesOnly } from '@/lib/permissions'
import { NextResponse } from 'next/server'
import { emailValida, isLinkLibero } from '@/lib/sales-link-libero'

export async function POST(request: Request) {
  const { token, fullName, password, email: emailScritta } = await request.json()

  if (!token || !fullName || !password) {
    return NextResponse.json({ error: 'Dati mancanti' }, { status: 400 })
  }

  if (password.length < 6) {
    return NextResponse.json({ error: 'La password deve avere almeno 6 caratteri' }, { status: 400 })
  }

  const supabase = createAdminClient()

  const { data: invite, error: invError } = await supabase
    .from('invitations')
    .select('*')
    .eq('token', token)
    .single()

  if (invError || !invite) {
    return NextResponse.json({ error: 'Invito non trovato' }, { status: 404 })
  }

  if (invite.accepted_at) {
    return NextResponse.json({ error: 'Invito già utilizzato' }, { status: 410 })
  }

  if (new Date(invite.expires_at) < new Date()) {
    return NextResponse.json({ error: 'Invito scaduto' }, { status: 410 })
  }

  // il link libero non ha un'email: la scrive chi si registra
  const libero = isLinkLibero(invite.email)
  const email: string = libero ? String(emailScritta ?? '').trim().toLowerCase() : invite.email
  if (libero && !emailValida(email)) return NextResponse.json({ error: 'Scrivi un indirizzo email valido' }, { status: 400 })

  // Controlla se l'utente esiste già in auth
  const { data: existingUsers } = await supabase.auth.admin.listUsers()
  const existingUser = existingUsers?.users?.find(u => u.email?.toLowerCase() === email.toLowerCase())

  if (existingUser) {
    return NextResponse.json({ error: 'Un account con questa email esiste già. Accedi dalla pagina di login.' }, { status: 409 })
  }

  // Crea utente in Supabase Auth
  const { data: authData, error: authError } = await supabase.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: {
      full_name: fullName,
      app_role: invite.app_role,
    },
  })

  if (authError || !authData.user) {
    return NextResponse.json({ error: authError?.message ?? 'Errore creazione account' }, { status: 500 })
  }

  // app_role → role: unica fonte di verità in lib/permissions. Un ruolo non-admin
  // diventa 'team' e il middleware lo confina a /workspace. (Prima 'partner' qui
  // era mappato a 'guest', incoerente con l'admin che cambia ruolo.)
  const role = coarseRole(invite.app_role)

  // Aggiorna profilo (il trigger handle_new_user dovrebbe già averlo creato)
  const { error: erroreProfilo } = await supabase.from('profiles').upsert({
    id: authData.user.id,
    email,
    full_name: fullName,
    role,
    app_role: invite.app_role,
    area: invite.area,
    job_title: invite.job_title,
    // l'invito alle vendite apre una richiesta: entra solo dopo l'approvazione di un admin
    is_active: !isSalesOnly(invite.app_role),
  }, { onConflict: 'id' })
  if (erroreProfilo) {
    // senza profilo l'account resterebbe un guest che occupa l'email
    await supabase.auth.admin.deleteUser(authData.user.id)
    return NextResponse.json({ error: 'Account non creato. Chiedi un nuovo invito.' }, { status: 500 })
  }

  /* §505 — l'invito commerciale porta con sé cosa si vede. Senza permesso
     l'account esisterebbe e non aprirebbe niente: l'invito resta non usato e
     l'errore si dice. */
  if (isSalesOnly(invite.app_role)) {
    const { error: permessi } = await supabase.from('profile_permissions').upsert([
      { profile_id: authData.user.id, permission: 'can_view_deals', granted: true, granted_by: invite.invited_by },
      { profile_id: authData.user.id, permission: 'can_view_all_deals', granted: invite.vede_tutti_lead === true, granted_by: invite.invited_by },
    ], { onConflict: 'profile_id,permission' })
    if (permessi) {
      console.error('Invito commerciale', permessi.code, permessi.message)
      return NextResponse.json({ error: 'Account creato ma non abilitato: chiedi a un amministratore di abilitarlo dal commerciale.' }, { status: 500 })
    }
  }

  // chi ha invitato e gli admin lo vengono a sapere dalla campanella; senza notifica la richiesta resta lì
  if (isSalesOnly(invite.app_role)) {
    try {
      const { data: admin } = await supabase.from('profiles').select('id').in('app_role', ['super_admin', 'founder', 'admin']).eq('is_active', true)
      const dest = Array.from(new Set([...(admin ?? []).map(a => a.id as string), ...(invite.invited_by ? [invite.invited_by as string] : [])]))
      if (dest.length) {
        const { error } = await supabase.from('notifications').insert(dest.map(id => ({
          user_id: id, profile_id: id, type: 'task_assigned',
          title: 'Nuova richiesta di accesso alle Vendite', body: `${String(fullName).trim().slice(0, 80)} · ${email}`, link: '/vendite/inviti',
        })))
        if (error) console.error('Invito commerciale: notifica non mandata', error.message)
      }
    } catch (e) { console.error('Invito commerciale: notifica non mandata', (e as Error).message) }
  }

  // Segna invito come accettato. Per le vendite la riga resta finché l'admin non approva o rifiuta
  await supabase.from('invitations').update({
    accepted_at: new Date().toISOString(),
    ...(libero ? { email } : {}),
  }).eq('id', invite.id)

  return NextResponse.json({ success: true, inAttesa: isSalesOnly(invite.app_role) })
}
