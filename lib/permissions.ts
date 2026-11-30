import type { AppRole, PermissionSection, PermissionAction, Profile, RolePermission } from './types/database'

export const SUPER_ADMIN_EMAILS = ['m.lucci@twobee.it']

export const ROLE_LABELS: Record<AppRole, string> = {
  super_admin: 'Super Admin',
  founder:     'Founder',
  admin:       'Admin',
  manager:     'Manager',
  senior:      'Senior',
  junior:      'Junior',
  stage:       'Stage',
  freelance:   'Freelance',
  partner:     'Partner',
  viewer:      'Viewer',
  client:      'Cliente',
  guest:       'Ospite',
  commerciale: 'Commerciale',
  smm:         'Social Media Manager',
}

export const ROLE_COLORS: Record<AppRole, string> = {
  super_admin: 'bg-gold text-black',
  founder:     'bg-gold/30 text-gold border border-gold/40',
  admin:       'bg-gold/20 text-gold border border-gold/30',
  manager:     'bg-red-500/20 text-red-400 border border-red-500/30',
  senior:      'bg-blue-500/20 text-blue-400 border border-blue-500/30',
  junior:      'bg-green-500/20 text-green-400 border border-green-500/30',
  stage:       'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30',
  freelance:   'bg-orange-500/20 text-orange-400 border border-orange-500/30',
  partner:     'bg-violet-500/20 text-violet-400 border border-violet-500/30',
  viewer:      'bg-purple-500/20 text-purple-400 border border-purple-500/30',
  client:      'bg-gray-500/20 text-gray-400 border border-gray-500/30',
  guest:       'bg-teal-500/20 text-teal-400 border border-teal-500/30',
  commerciale: 'bg-gold-dim text-gold-text border border-border',
  smm:         'bg-gold-dim text-gold-text border border-border',
}

export const SECTIONS: PermissionSection[] = ['clienti', 'fatturazione', 'task', 'chat', 'report', 'customer_care', 'impostazioni', 'mrr', 'anagrafica_fiscale']
export const ACTIONS: PermissionAction[] = ['view', 'create', 'edit', 'delete']

export const SECTION_LABELS: Record<PermissionSection, string> = {
  clienti: 'Clienti',
  fatturazione: 'Fatturazione',
  task: 'Task & Progetti',
  chat: 'Chat',
  report: 'Report KPI',
  customer_care: 'Customer Care',
  impostazioni: 'Impostazioni',
  mrr: 'MRR / Dati finanziari',
  anagrafica_fiscale: 'Anagrafica fiscale (P.IVA)',
}

export const ACTION_LABELS: Record<PermissionAction, string> = {
  view: 'Visualizza', create: 'Crea', edit: 'Modifica', delete: 'Elimina',
}

// ─── Gruppi di ruolo ─────────────────────────────────────────────────────────
// Unica fonte di verità: il middleware e la UI devono concordare, altrimenti si
// nasconde una voce di menu lasciando la rotta raggiungibile.

/** Accesso al tool completo (dashboard admin, controllo gestione, direzione…) */
export const ADMIN_ROLES: AppRole[] = ['super_admin', 'founder', 'admin']

/** Dipendenti, collaboratori e partner: vivono solo dentro /workspace */
export const WORKSPACE_ROLES: AppRole[] = ['manager', 'senior', 'junior', 'stage', 'freelance', 'partner']

/** Il cliente accede a /portale; azienda e progetto si verificano per richiesta. */
export const CLIENT_ROLES: AppRole[] = ['client']

/* §409 — Chi è «uno di noi», per gli elenchi di assegnazione.
   `profiles.role` è NOT NULL e vincolato a admin|team|client|guest, ed è quello
   che la RLS legge da `get_my_role()`: è la definizione affidabile, e si usa
   **nella query**, così i profili del portale non arrivano nemmeno al browser.
   `app_role` si guarda comunque perché un invito al portale crea un profilo
   guest/guest e un profilo vecchio può avere l'uno senza l'altro allineato. */
export const INTERNAL_COARSE_ROLES = ['admin', 'team'] as const

/**
 * Un account del portale cliente non è un assegnatario del nostro lavoro.
 *
 * `CLIENT_ROLES` da solo non basta e il difetto si è visto: copre `client` e
 * non `guest`, mentre `inviteClientPortal` crea proprio un **guest** (trigger
 * della 224). Risultato: il referente di un cliente compariva fra le persone a
 * cui assegnare una milestone, su qualunque progetto di qualunque azienda.
 *
 * Una milestone è lavoro nostro. Se serve qualcosa dal cliente la strada è la
 * **task al cliente**, che sceglie fra i referenti di quell'azienda e gli
 * arriva nel portale come attività.
 */
export function isPortalAccount(p: {
  role?: string | null
  app_role?: string | null
} | null | undefined): boolean {
  if (!p) return false
  return p.role === 'client' || p.role === 'guest'
    || p.app_role === 'client' || p.app_role === 'guest'
}

/**
 * §505 — chi entra **solo** nella sezione commerciale (`/vendite`), con
 * un'email del dominio o di fuori. `role` resta `guest`: non è staff, quindi
 * per la RLS non è `team`, e la migration gli chiude con una policy restrittiva
 * tutto quello che non è commerciale. Cosa vede lo decidono i permessi
 * `can_view_deals` / `can_view_all_deals`, mai il ruolo.
 */
export function isSalesOnly(appRole: string | null | undefined): boolean {
  return appRole === 'commerciale'
}

/**
 * §509 — chi entra **solo** in Social (`/smm`), con un'email del dominio o di
 * fuori. Come il commerciale: `role` resta `guest`, per la RLS non è `team`, e
 * vede soltanto i clienti che le vengono assegnati.
 */
export function isSocialOnly(appRole: string | null | undefined): boolean {
  return appRole === 'smm'
}

/** la casa di chi ha una sezione sola: da lì non esce. `null` per tutti gli altri */
export function sezioneUnica(appRole: string | null | undefined): '/vendite' | '/smm' | null {
  return isSalesOnly(appRole) ? '/vendite' : isSocialOnly(appRole) ? '/smm' : null
}

/** a chi si può concedere l'area commerciale: il workspace e chi vive solo lì */
export function isSalesEligible(appRole: string | null | undefined): boolean {
  return isWorkspaceRole(appRole) || isSalesOnly(appRole)
}

/**
 * Risorse ESTERNE: freelance (P.IVA) e partner. Hanno role='team' come il resto
 * del workspace. Lo scoping per progetto (RLS 106) è caduto con la 146: va
 * riscritto sul nuovo flusso di progetto prima di riaprire loro qualcosa.
 */
export const EXTERNAL_ROLES: AppRole[] = ['freelance', 'partner']

export function isExternalResource(appRole: string | null | undefined): boolean {
  return EXTERNAL_ROLES.includes(appRole as AppRole)
}

/**
 * §446 — chi legge il **titolo** degli eventi dei colleghi nel calendario.
 *
 * Lo staff interno: admin e dipendenti (manager, senior, junior, stage). Prima
 * degli altri si vedeva solo «Occupato», e per organizzare una riunione bisognava
 * chiedere a voce che cosa ci fosse in agenda. Descrizione, invitati e link
 * restano del proprietario, e un evento privato resta «Occupato» per tutti.
 * Freelance e partner no: lavorano con noi, non dentro l'agenda di tutti.
 */
export function vedeTitoliColleghi(appRole: string | null | undefined, email?: string | null): boolean {
  return isSuperAdminRaw(email ?? null, appRole ?? null) || isAdminRole(appRole)
    || ['manager', 'senior', 'junior', 'stage'].includes(appRole ?? '')
}

/**
 * §316 — Chi vede in chiaro chiavi API e password degli account dei clienti
 * (tab Chiavi e Accessi, azioni `reveal*`). Staff interno: admin e dipendenti.
 * Freelance e partner sono fuori, e `viewer` è sola lettura per definizione.
 * Unica fonte per UI (tab montati) e guard server (`requireInternalStaff`).
 */
export const TRACKING_SECRET_ROLES: AppRole[] = [...ADMIN_ROLES, 'manager', 'senior', 'junior', 'stage']

export function canSeeTrackingSecrets(appRole: string | null | undefined): boolean {
  return TRACKING_SECRET_ROLES.includes(appRole as AppRole)
}

/**
 * Chiavi condivise del tracking (service account GA4, token Meta): valgono per
 * tutto il portafoglio, quindi le tocca chi risponde del portafoglio — admin e
 * manager. Senior, junior e stage generano i report ma non le sostituiscono.
 */
export const TRACKING_SHARED_ROLES: AppRole[] = [...ADMIN_ROLES, 'manager']

/**
 * Chi apre l'area file dei clienti. È la stessa lista di `portal_is_staff()`
 * (244) e di `portal_assert_staff_actor()` (251), che decidono davvero: il
 * database passa le righe solo a loro. Freelance, partner e viewer ne restano
 * fuori, e la pagina deve dirlo invece di mostrare uno spazio vuoto.
 */
export const PORTAL_STAFF_ROLES: AppRole[] = [...ADMIN_ROLES, 'manager', 'senior', 'junior', 'stage']

export function canManageAgencyKeys(appRole: string | null | undefined): boolean {
  return TRACKING_SHARED_ROLES.includes(appRole as AppRole)
}

/**
 * §317 — chi apre una nuova anagrafica cliente. Era riservata all'admin, ma il
 * cliente nuovo lo porta chi lo ha in mano: i manager lo incontrano prima che
 * arrivi un contratto, e farlo aprire a un altro significava rimandare
 * referenti e canali a quando qualcuno passava dal portale admin.
 *
 * Creare **non** è gestire: l'anagrafica (canone, dati fiscali, label) e
 * l'eliminazione restano admin — la `NewClientModal` non chiede numeri
 * (`mrr: 0`, `payment_status: 'in_attesa'`, avvio a oggi: li riscrive il primo
 * contratto venduto, §169), quindi il workspace resta senza economics.
 */
export const CLIENT_CREATE_ROLES: AppRole[] = [...ADMIN_ROLES, 'manager']

export function canCreateClients(appRole: string | null | undefined): boolean {
  return CLIENT_CREATE_ROLES.includes(appRole as AppRole)
}

/**
 * §339 — chi governa un progetto: struttura, titoli, creazione, eliminazione.
 *
 * Era una riga scritta a mano in due pagine — `role === 'admin' || (app_role ===
 * 'manager' && (project.manager_id === userId || isMemberManager))` — e nessun
 * manager ci passava. La ragione non era il ruolo ma il **dato**: Sabrina è
 * membro di sei progetti e su tutti e sei `role_in_project` è nullo, quindi la
 * condizione era falsa ovunque. Un permesso che dipende da una colonna che
 * nessuno compila è un permesso che non esiste, e si scopre solo quando
 * qualcuno prova a spostare una data e trova tutto spento.
 *
 * Adesso **manager vuol dire manager**, su qualunque progetto. Il perimetro per
 * progetto si è rivelato una finzione: c'era nel codice e non nei dati. Chi
 * lavora sulla propria roba non passa nemmeno da qui (§322): milestone in
 * carico e task assegnate si toccano sempre, anche senza governo.
 */
export const PROJECT_GOVERN_ROLES: AppRole[] = [...ADMIN_ROLES, 'manager']

export function canGovernProjects(p: {
  role?: string | null
  app_role?: string | null
} | null | undefined): boolean {
  if (!p) return false
  /* `role === 'admin'` copre chi è stato promosso dalla mappatura grossolana
     (§329) senza avere un `app_role` dell'elenco chiuso. */
  return p.role === 'admin' || PROJECT_GOVERN_ROLES.includes(p.app_role as AppRole)
}

export function isAdminRole(appRole: string | null | undefined): boolean {
  return ADMIN_ROLES.includes(appRole as AppRole)
}

export function isWorkspaceRole(appRole: string | null | undefined): boolean {
  return WORKSPACE_ROLES.includes(appRole as AppRole)
}

/**
 * app_role (granulare) → role (grezzo, quello che legge la RLS via get_my_role()
 * e su cui si appoggia il routing). Unica fonte di verità: la usano la
 * registrazione (invite/accept), l'admin che cambia ruolo, e implicitamente il
 * middleware. Se qui e altrove divergono, un utente finisce nel portale sbagliato.
 *
 * `viewer` è staff a sola lettura → 'team' (vive in /workspace, non nel tool admin).
 * `partner` è una risorsa esterna che lavora come il team → 'team', NON 'guest'.
 */
export function coarseRole(appRole: string | null | undefined): 'admin' | 'team' | 'client' | 'guest' {
  if (isAdminRole(appRole)) return 'admin'
  if (isWorkspaceRole(appRole) || appRole === 'viewer') return 'team'
  if (appRole === 'client') return 'client'
  return 'guest'
}

/** True se l'utente è super admin (GOD MODE) */
export function isSuperAdmin(profile: Profile | null): boolean {
  if (!profile) return false
  // Controlla sia email che app_role per robustezza (il campo email potrebbe non essere sincronizzato)
  return (!!profile.email && SUPER_ADMIN_EMAILS.includes(profile.email)) || profile.app_role === 'super_admin'
}

/** Variante per il middleware, dove abbiamo email e app_role sciolti (niente Profile completo) */
export function isSuperAdminRaw(email: string | null | undefined, appRole: string | null | undefined): boolean {
  return (!!email && SUPER_ADMIN_EMAILS.includes(email)) || appRole === 'super_admin'
}

export function canPreviewClientPortal(profile: {
  email?: string | null; app_role?: string | null; is_active?: boolean | null
} | null | undefined): boolean {
  return !!profile && profile.is_active !== false && (
    isSuperAdminRaw(profile.email, profile.app_role) || isAdminRole(profile.app_role) || profile.app_role === 'manager'
  )
}

export function canManageClientPortal(profile: Parameters<typeof canPreviewClientPortal>[0]): boolean {
  return canPreviewClientPortal(profile)
}

/** True se può gestire utenti e permessi */
export function isAdminOrAbove(profile: Profile | null): boolean {
  if (!profile) return false
  if (isSuperAdmin(profile)) return true
  return profile.app_role === 'admin'
}

/** Controlla un singolo permesso da una lista pre-caricata */
export function hasPermission(
  profile: Profile | null,
  perms: RolePermission[],
  section: PermissionSection,
  action: PermissionAction,
): boolean {
  if (!profile) return false
  if (isSuperAdmin(profile)) return true
  if (profile.app_role === 'admin') return true
  return perms.some((p) => p.role === profile.app_role && p.section === section && p.action === action && p.allowed)
}

/** Costruisce una mappa permessi per ruolo: { manager: { clienti: { view: true, ... }, ... } } */
export function buildPermMap(perms: RolePermission[]): Record<string, Record<string, Record<string, boolean>>> {
  const map: Record<string, Record<string, Record<string, boolean>>> = {}
  for (const p of perms) {
    if (!map[p.role]) map[p.role] = {}
    if (!map[p.role][p.section]) map[p.role][p.section] = {}
    map[p.role][p.section][p.action] = p.allowed
  }
  return map
}

/**
 * §234 — chi può vedere i numeri, e nient'altro lo decide.
 *
 * Il conto economico, la banca, il fiscale, i compensi e il costo del lavoro
 * sono la cosa più sensibile che c'è nel tool: li vedono **super admin e
 * admin**, e la domanda si fa qui invece che in sette copie sparse fra le
 * server action.
 *
 * Guarda `app_role`, non `role`. Sono due cose diverse: `role` è la mappatura
 * grossolana che serve alla RLS (`get_my_role()`), e ci cade dentro chiunque sia
 * stato promosso `admin` di ruolo senza esserlo di funzione. Il gate del
 * dominio economico è l'ultimo posto dove si può essere generosi.
 */
export function canSeeEconomics(p: {
  email?: string | null; app_role?: string | null
} | null | undefined): boolean {
  if (!p) return false
  return isSuperAdminRaw(p.email, p.app_role) || isAdminRole(p.app_role)
}

// La scheda operativa non concede accesso ai dati fiscali né alla modifica.
export function canSeeClientAnagrafica(p: {
  email?: string | null; app_role?: string | null
} | null | undefined): boolean {
  return canSeeEconomics(p) || p?.app_role === 'manager'
}
