import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { isWorkspaceRole, isAdminRole, isSuperAdminRaw, canPreviewClientPortal, sezioneUnica } from '@/lib/permissions'
import { isPortalRole } from '@/lib/portal/model'
import { ammessoInTest, eTest } from '@/lib/ambiente'
import { createAdminClient } from '@/lib/supabase/admin'
import { decidiMfa, politicaValida, type PoliticaMfa } from '@/lib/sicurezza'

/**
 * Il middleware gira su **ogni** navigazione e su ogni prefetch che Next fa per
 * i link visibili: quello che costa qui si paga decine di volte per pagina.
 * Faceva due andate e ritorni in fila — il server di auth per verificare il
 * token, poi il database per leggere il ruolo — prima ancora che la pagina
 * iniziasse a comporsi.
 *
 * La riga del ruolo cambia forse una volta al mese, quindi si tiene in memoria
 * per mezzo minuto. Il rischio è dichiarato: chi viene retrocesso conserva il
 * vecchio instradamento fino a 30 secondi. Per questo il gate non è solo qui —
 * il layout della dashboard rilegge il ruolo dal database senza cache, ed è lì
 * che un utente workspace viene rimandato indietro.
 */
const ROLE_TTL_MS = 30_000
const ROLE_CACHE_MAX = 500
type CachedRole = { role?: string | null; app_role?: string | null; email?: string | null; is_active?: boolean | null; at: number }
const roleCache = new Map<string, CachedRole>()

/* §525 — il codice a due passaggi. Chi ha un fattore attivo e non ha superato il
   codice non entra; chi non ce l'ha lo attiva solo se la politica lo chiede. I
   fattori si leggono dal server di auth con la chiave di servizio — mai dal
   cookie, che l'utente può riscrivere e dove basterebbe togliere la riga dei
   fattori per saltare il controllo. Se la lettura inciampa si **salta** il
   controllo invece di chiudere fuori tutti: `MFA_DISABLED=1` è la porta di
   servizio per il resto. */
const MFA_TTL_MS = 30_000
const mfaCache = new Map<string, { ha: boolean; at: number }>()
let politicaCache: { v: PoliticaMfa; at: number } | null = null

async function haFattoreAttivo(userId: string): Promise<boolean | null> {
  const hit = mfaCache.get(userId)
  if (hit && Date.now() - hit.at < MFA_TTL_MS) return hit.ha
  try {
    const { data, error } = await createAdminClient().auth.admin.mfa.listFactors({ userId })
    if (error) { console.error('[mfa] fattori non letti:', error.message); return null }
    const ha = (data?.factors ?? []).some(f => f.factor_type === 'totp' && f.status === 'verified')
    if (mfaCache.size >= ROLE_CACHE_MAX) { const old = mfaCache.keys().next().value; if (old) mfaCache.delete(old) }
    mfaCache.set(userId, { ha, at: Date.now() })
    return ha
  } catch (e) { console.error('[mfa] fattori non letti:', (e as Error).message); return null }
}

async function politicaMfa(): Promise<PoliticaMfa> {
  if (politicaCache && Date.now() - politicaCache.at < 60_000) return politicaCache.v
  try {
    const { data } = await createAdminClient().from('security_settings').select('mfa_required').eq('id', true).maybeSingle()
    const v = politicaValida(data?.mfa_required) ? data!.mfa_required as PoliticaMfa : 'nessuno'
    politicaCache = { v, at: Date.now() }
    return v
  } catch { return 'nessuno' }
}

function readRole(userId: string): CachedRole | null {
  const hit = roleCache.get(userId)
  if (!hit) return null
  if (Date.now() - hit.at > ROLE_TTL_MS) { roleCache.delete(userId); return null }
  return hit
}

function writeRole(userId: string, row: Omit<CachedRole, 'at'>) {
  // Mappa in memoria di un processo che vive a lungo: senza un tetto cresce
  // con ogni utente che è passato di qui. La prima chiave è la più vecchia.
  if (roleCache.size >= ROLE_CACHE_MAX) {
    const oldest = roleCache.keys().next().value
    if (oldest) roleCache.delete(oldest)
  }
  roleCache.set(userId, { ...row, at: Date.now() })
}

/* §505 — le sole rotte API di un account «commerciale». Le altre si chiudono qui
   perché ognuna si autentica per conto suo, e più di una si accontenta di
   «c'è una sessione» pensando che chi ce l'ha sia di casa. */
const API_COMUNI = ['/api/invite/', '/api/public/', '/api/version', '/api/auth/']
// §517 — il calendario (la propria agenda) per tutti e due; la lavagna per il Social
const API_SEZIONE = {
  '/vendite': ['/api/sales/', '/api/google/auth', '/api/google/callback', '/api/google/events', '/api/google/disconnect'],
  '/smm': ['/api/social/', '/api/area-cliente/', '/api/portale/materiali/', '/api/lavagna/', '/api/google/auth', '/api/google/callback', '/api/google/events', '/api/google/disconnect'],
}

const PROTECTED_PATHS = [
  '/vendite',
  '/smm',
  '/dashboard',
  '/clienti',
  '/commerciale',
  '/customer-care',
  '/calendario',
  '/documenti',
  '/chat',
  '/impostazioni',
  '/workspace',
  '/hr',
  '/feedback',
  '/tracking',
  '/portale',
  '/progetti',
  '/social',
  '/linkedin',
  '/economics',
  '/ad-hoc',
  '/le-mie-attivita',
  '/consenso',
  '/sicurezza',
]

export async function middleware(request: NextRequest) {
  const pathname = request.nextUrl.pathname

  // Il percorso viaggia in un header perché i layout non lo conoscono: quello
  // della dashboard deve poter lasciar passare /impostazioni/profilo, che la
  // sidebar del workspace linka, e fermare tutto il resto.
  const forward = () => {
    const headers = new Headers(request.headers)
    headers.set('x-pathname', pathname)
    headers.set('x-portal-client', request.nextUrl.searchParams.get('client') ?? '')
    return NextResponse.next({ request: { headers } })
  }

  // Le rotte API gestiscono da sole l'autenticazione: non devono passare dal
  // routing per ruolo, altrimenti un utente workspace verrebbe reindirizzato a
  // /workspace anche quando chiama /api/google/* (collegamento ed eventi).
  // Il controllo sta **prima** di getUser: una chiamata API non deve pagare la
  // verifica del token due volte, una qui e una nella rotta.
  const isApi = pathname.startsWith('/api/')
  if (isApi && API_COMUNI.some((p) => pathname.startsWith(p))) return forward()

  const isProtected = PROTECTED_PATHS.some((p) => pathname.startsWith(p))
  const isEntryPoint = pathname === '/login' || pathname === '/'

  let supabaseResponse = forward()

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet: { name: string; value: string; options?: Parameters<typeof supabaseResponse.cookies.set>[2] }[]) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          )
          // `forward()` ricostruisce gli header da `request`, che qui ha già i
          // cookie nuovi: il token appena rinnovato arriva alla pagina.
          supabaseResponse = forward()
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  /* §488 — il token si verifica **qui**, con la chiave pubblica del progetto
     (ES256, tenuta in memoria dieci minuti), invece di chiederlo al server di
     auth: misurato da questo server, quella chiamata costava 378 ms di mediana
     e oltre un secondo una volta su dieci, a ogni navigazione e a ogni prefetch.
     Se il token è scaduto `getClaims` lo rinnova come faceva `getUser`. Quello
     che si perde è la revoca istantanea di una sessione rubata (vale fino alla
     scadenza del token, un'ora); disattivazione e cambio di ruolo restano
     immediati, perché li decide la riga di `profiles` qui sotto. */
  const { data: verificato } = await supabase.auth.getClaims()
  const user = verificato?.claims?.sub ? { id: verificato.claims.sub } : null

  const redirectTo = (path: string) => {
    const url = request.nextUrl.clone()
    const [percorso, query] = path.split('?')
    url.pathname = percorso
    if (query !== undefined) url.search = `?${query}`
    return NextResponse.redirect(url)
  }

  if (!user) return isProtected && !isApi ? redirectTo('/login') : supabaseResponse

  // Il ruolo serve solo dove c'è una decisione da prendere: rotte protette e
  // porte d'ingresso. Su tutto il resto la query non cambierebbe la risposta.
  if (!isProtected && !isEntryPoint && !isApi) return supabaseResponse

  // Routing per ruolo; i layout e i lettori rivalidano senza cache del ruolo.
  let profile = readRole(user.id)
  if (!profile) {
    const { data } = await supabase
      .from('profiles').select('role, app_role, email, is_active').eq('id', user.id).single()
    profile = { ...(data ?? {}), at: Date.now() }
    if (data) writeRole(user.id, data)
  }

  const role = profile?.role
  const appRole = profile?.app_role
  // nella copia di test entra solo il super admin (docs/ambiente-test.md)
  if (eTest() && !ammessoInTest(profile)) {
    if (isApi) return NextResponse.json({ error: 'Ambiente di test riservato' }, { status: 403 })
    return pathname === '/login' ? supabaseResponse : redirectTo('/login')
  }

  // §505, §509 — chi ha una sezione sola vive lì e da nessun'altra parte
  const casa = sezioneUnica(appRole)
  if (isApi) {
    return casa && !API_SEZIONE[casa].some((p) => pathname.startsWith(p))
      ? NextResponse.json({ error: 'Non autorizzato' }, { status: 403 }) : supabaseResponse
  }
  // senza riga in `profiles` non si sa chi sia: non entra da nessuna parte
  if (!profile.role && !profile.app_role) return pathname === '/login' ? supabaseResponse : redirectTo('/login?profilo=1')
  if (profile?.is_active === false) return pathname === '/login' || pathname === '/attesa' ? supabaseResponse : redirectTo('/attesa')

  if (process.env.MFA_DISABLED !== '1') {
    const fattore = await haFattoreAttivo(user.id)
    if (fattore !== null) {
      const esito = decidiMfa({
        politica: await politicaMfa(), haFattore: fattore, aal: (verificato?.claims as { aal?: string } | undefined)?.aal,
        admin: isSuperAdminRaw(profile?.email, appRole) || isAdminRole(appRole) || role === 'admin',
        portale: isPortalRole(profile), percorso: pathname,
      })
      // a metà accesso la pagina di login resta lì a chiedere il codice: rimandarla alla dashboard farebbe un giro
      if (esito === 'ok' && fattore && pathname === '/login' && (verificato?.claims as { aal?: string } | undefined)?.aal !== 'aal2') return supabaseResponse
      if (esito !== 'ok') {
        if (isApi) return NextResponse.json({ error: esito === 'sfida' ? 'Serve il codice di verifica' : 'Attiva il codice di verifica' }, { status: 401 })
        const url = request.nextUrl.clone()
        url.pathname = esito === 'sfida' ? '/login' : '/sicurezza'
        url.search = esito === 'sfida' ? '?mfa=1' : '?obbligatorio=1'
        return NextResponse.redirect(url)
      }
    }
  }

  if (casa) {
    // §524 — la pagina del consenso è l'unica uscita lecita dalla propria sezione
    const dentro = pathname === casa || pathname.startsWith(`${casa}/`) || pathname === '/consenso' || pathname === '/sicurezza'
    return dentro ? supabaseResponse : redirectTo(casa)
  }

  const isSuper = isSuperAdminRaw(profile?.email, appRole)
  const isAdminLevel = isSuper || role === 'admin' || isAdminRole(appRole)
  // Confinato a /workspace: chiunque sia staff non-admin. Non basta guardare
  // WORKSPACE_ROLES (manager…partner): un `viewer`, o un legacy con role='team'
  // e app_role fuori lista, altrimenti raggiungerebbe il tool admin completo.
  const isWorkspace = !isAdminLevel && (isWorkspaceRole(appRole) || role === 'team')
  const isClientPortal = pathname === '/portale' || pathname.startsWith('/portale/')
  if (isClientPortal && canPreviewClientPortal(profile)) return supabaseResponse

  if (isWorkspace) {
    const allowedForWorkspace =
      pathname === '/workspace' ||
      pathname.startsWith('/workspace/') ||
      pathname.startsWith('/onboarding') ||
      pathname === '/consenso' || pathname === '/sicurezza' ||
      pathname === '/impostazioni/profilo'
    if (!allowedForWorkspace) return redirectTo('/workspace')
    if (isEntryPoint) return redirectTo('/workspace')
    return supabaseResponse
  }

  // Admin/super_admin possono visitare /workspace senza restrizioni
  if (isAdminLevel && (pathname === '/workspace' || pathname.startsWith('/workspace/'))) {
    return supabaseResponse
  }

  const isPortalUser = isPortalRole(profile)
  if (isPortalUser) {
    const allowed =
      pathname === '/portale' || pathname.startsWith('/portale/') ||
      pathname.startsWith('/onboarding')
    if (!allowed) return redirectTo('/portale')
    return supabaseResponse
  }

  if (isClientPortal) {
    return redirectTo('/dashboard')
  }

  if (isEntryPoint) return redirectTo('/dashboard')

  return supabaseResponse
}

export const config = {
  matcher: [
    // Fuori: gli asset serviti dal filesystem. Ognuno che entrava qui pagava
    // una verifica del token per un file che non ha sessione.
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico|woff|woff2|ttf|otf|txt|xml|webmanifest|mp4|webm|pdf)$).*)',
  ],
}
