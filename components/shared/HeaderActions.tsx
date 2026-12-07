'use client'

/**
 * §350 — le azioni di testata, **le stesse nei due portali**.
 *
 * Notifiche, profilo e tema esistevano solo nell'intestazione admin: chi lavora
 * nel workspace non vedeva arrivare una notifica, non aveva da dove uscire e il
 * tema poteva cambiarlo solo dalla barra laterale, che da telefono non c'è. Non
 * era una scelta — era la testata del workspace scritta a parte, e quello che
 * nasce a parte resta indietro.
 *
 * Il portale cambia due cose e nessuna riguarda cosa si può fare: **dove porta
 * il profilo** (`/impostazioni/profilo` o `/workspace/profilo`) e se compare la
 * voce Impostazioni, che è una pagina del portale admin — mostrarla a chi il
 * middleware rimbalza sarebbe un link che non porta da nessuna parte (§211).
 */

import { useState, useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { Bell, LogOut, User, Settings, ChevronDown, Crown, CheckCheck, ShieldCheck } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { toast } from 'sonner'
import { getInitials } from '@/lib/utils'
import type { Profile, Notification } from '@/lib/types/database'
import { SUPER_ADMIN_EMAILS, ROLE_LABELS } from '@/lib/permissions'
import { ThemeToggle } from '@/components/theme/ThemeToggle'

const NOTIF_ICONS: Record<string, string> = {
  task_assigned: '✅', milestone_assigned: '⚑', task_due: '⏰', mention: '💬',
  approval_request: '🔔', approval_resolved: '✓', invite: '✉️', new_lead: '🎯',
  client_lost: '💔', access_request: '🔑', followup_reminder: '📞', lead_stato: '🎯',
}

function timeAgo(date: string) {
  const diff = Date.now() - new Date(date).getTime()
  const m = Math.floor(diff / 60000)
  if (m < 1) return 'adesso'
  if (m < 60) return `${m}m fa`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h}h fa`
  return `${Math.floor(h / 24)}g fa`
}


export function HeaderActions({ profile, portal = 'admin' }: {
  profile: Profile | null
  /** §505 — `vendite` e `smm`: niente profilo né impostazioni, sono pagine di altri portali */
  portal?: 'admin' | 'workspace' | 'vendite' | 'smm'
}) {
  const router = useRouter()
  const [dropdownOpen, setDropdownOpen] = useState(false)
  const [notifOpen, setNotifOpen] = useState(false)
  const [notifications, setNotifications] = useState<Notification[]>([])
  const notifRef = useRef<HTMLDivElement>(null)
  const isGod = SUPER_ADMIN_EMAILS.includes(profile?.email ?? '')
  const unreadCount = notifications.filter((n) => !n.read).length

  useEffect(() => {
    if (!profile) return
    const supabase = createClient()

    const fetchNotifs = async () => {
      /* §350 — **si legge come legge la RLS**: `user_id = auth.uid() OR
         profile_id = auth.uid()` (009). La campanella filtrava sul solo
         `user_id`, e undici notifiche su ventitré — scritte da un produttore
         che riempiva il solo `profile_id` — erano leggibili dal database e
         invisibili sullo schermo. Una notifica che il database consegna e
         l'interfaccia non mostra è peggio di una che non esiste: il sistema
         sembra funzionare. */
      const { data } = await supabase
        .from('notifications')
        .select('*')
        .or(`user_id.eq.${profile.id},profile_id.eq.${profile.id}`)
        .order('created_at', { ascending: false })
        .limit(30)
      setNotifications((data ?? []) as Notification[])
    }

    fetchNotifs()

    const channel = supabase
      .channel('notif-realtime')
      /* Il filtro realtime regge una colonna sola: `user_id`, che dalla 232 è
         sempre valorizzata (il trigger copia l'una nell'altra). Una riga che
         arrivasse col solo `profile_id` non farebbe scattare il toast, ma al
         ricarico ci sarebbe — il taglio è fra «subito» e «alla prossima
         apertura», non fra «c'è» e «non c'è». */
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${profile.id}` },
        (payload) => {
          const n = payload.new as Notification
          setNotifications((p) => [n, ...p])
          toast(n.title, { description: n.body ?? undefined, icon: NOTIF_ICONS[n.type] ?? '🔔' })
        })
      .subscribe()

    return () => { supabase.removeChannel(channel) }
  }, [profile])

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) setNotifOpen(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  const markAllRead = async () => {
    if (!profile) return
    const supabase = createClient()
    await supabase.from('notifications').update({ read: true })
      .or(`user_id.eq.${profile.id},profile_id.eq.${profile.id}`).eq('read', false)
    setNotifications((p) => p.map((n) => ({ ...n, read: true })))
  }

  const markRead = async (id: string) => {
    const supabase = createClient()
    await supabase.from('notifications').update({ read: true }).eq('id', id)
    setNotifications((p) => p.filter((n) => n.id !== id))
  }

  const handleLogout = async () => {
    const supabase = createClient()
    await supabase.auth.signOut()
    router.push('/login')
    router.refresh()
  }

  return (
    <div className="flex items-center gap-1.5 lg:gap-3 ml-auto">
      <ThemeToggle collapsed />

      {/* Notifications bell */}
      <div className="relative" ref={notifRef}>
        <button onClick={() => setNotifOpen(!notifOpen)}
          className="relative p-2 text-text-tertiary hover:text-text-secondary transition-colors rounded-xl hover:bg-surface-hover">
          <Bell className="w-5 h-5" />
          {unreadCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 bg-gold text-on-gold text-2xs font-black rounded-full w-4 h-4 flex items-center justify-center">
              {unreadCount > 9 ? '9+' : unreadCount}
            </span>
          )}
        </button>

        {notifOpen && (
          <div className="absolute right-0 top-full mt-2 w-80 rounded-2xl shadow-2xl z-50 overflow-hidden bg-surface backdrop-blur-2xl border border-border-strong">
            <div className="flex items-center justify-between px-4 py-3 border-b border-border">
              <span className="text-sm font-bold text-text-primary font-heading">Notifiche</span>
              {unreadCount > 0 && (
                <button onClick={markAllRead} className="flex items-center gap-1 text-xs text-text-tertiary hover:text-gold-text">
                  <CheckCheck className="w-3.5 h-3.5" /> Segna tutte lette
                </button>
              )}
            </div>
            <div className="max-h-80 overflow-y-auto">
              {notifications.length === 0 ? (
                <div className="px-4 py-8 text-center text-text-tertiary text-sm">Nessuna notifica</div>
              ) : (
                notifications.map((n) => (
                  <button key={n.id} onClick={() => { markRead(n.id); if (n.link) router.push(n.link); setNotifOpen(false) }}
                    className={`w-full flex items-start gap-3 px-4 py-3 border-b border-border text-left hover:bg-surface-hover transition-colors ${!n.read ? 'bg-gold-dim' : ''}`}>
                    <span className="text-base shrink-0 mt-0.5">{NOTIF_ICONS[n.type] ?? '🔔'}</span>
                    <div className="flex-1 min-w-0">
                      <p className={`text-xs ${!n.read ? 'font-semibold text-text-primary' : 'text-text-secondary'}`}>{n.title}</p>
                      {n.body && <p className="text-2xs text-text-tertiary mt-0.5 truncate">{n.body}</p>}
                      <p className="text-2xs text-text-tertiary mt-1">{timeAgo(n.created_at)}</p>
                    </div>
                    {!n.read && <div className="w-2 h-2 rounded-full bg-gold shrink-0 mt-1.5" />}
                  </button>
                ))
              )}
            </div>
          </div>
        )}
      </div>

      {/* User dropdown */}
      <div className="relative">
        <button onClick={() => setDropdownOpen(!dropdownOpen)}
          className="flex items-center gap-2 p-1 rounded-xl hover:bg-surface-hover transition-colors">
          <div className="w-8 h-8 rounded-full bg-gold/10 border border-gold/20 flex items-center justify-center text-gold-text text-xs font-bold">
            {profile?.avatar_url
              ? <img src={profile.avatar_url} className="w-full h-full rounded-full object-cover" alt="" />
              : profile ? getInitials(profile.full_name) : 'U'}
          </div>
          {profile && (
            <div className="hidden sm:block text-left">
              <div className="flex items-center gap-1">
                <span className="text-sm font-medium text-text-secondary leading-tight">{profile.full_name.split(' ')[0]}</span>
                {isGod && <Crown className="w-3 h-3 text-gold-text" />}
              </div>
              <p className="text-2xs text-text-tertiary leading-tight capitalize">{SUPER_ADMIN_EMAILS.includes(profile.email) ? 'super admin' : (profile.app_role?.replace('_', ' ') ?? profile.role)}</p>
            </div>
          )}
          <ChevronDown className="w-4 h-4 text-text-tertiary hidden sm:block" />
        </button>

        {dropdownOpen && (
          <>
            <div className="fixed inset-0 z-40" onClick={() => setDropdownOpen(false)} />
            <div className="absolute right-0 top-full mt-2 w-52 rounded-2xl shadow-xl z-50 bg-surface backdrop-blur-2xl border border-border-strong">
              <div className="px-4 py-3 border-b border-border">
                <div className="flex items-center gap-1.5 mb-0.5">
                  <p className="text-sm font-semibold text-text-primary truncate">{profile?.full_name}</p>
                  {isGod && <Crown className="w-3.5 h-3.5 text-gold-text shrink-0" />}
                </div>
                <p className="text-xs text-text-tertiary truncate">{profile?.email}</p>
                {profile && (
                  <span className="inline-block mt-1.5 text-2xs font-bold px-2 py-0.5 rounded-full bg-gold-dim text-gold-text">
                    {SUPER_ADMIN_EMAILS.includes(profile.email) ? '👑 Super Admin' : (ROLE_LABELS[profile.app_role] ?? profile.role)}
                  </span>
                )}
              </div>
              <div className="p-1">
                {portal !== 'vendite' && portal !== 'smm' && <Link href="/impostazioni/profilo" onClick={() => setDropdownOpen(false)}
                  className="flex items-center gap-2 px-3 py-2 text-sm text-text-secondary hover:text-text-primary hover:bg-surface-hover rounded-xl transition-colors">
                  <User className="w-4 h-4" /> Il mio profilo
                </Link>}
                {portal !== 'vendite' && portal !== 'smm' && (isGod || profile?.app_role === 'admin') && (
                  <Link href="/impostazioni" onClick={() => setDropdownOpen(false)}
                    className="flex items-center gap-2 px-3 py-2 text-sm text-text-secondary hover:text-text-primary hover:bg-surface-hover rounded-xl transition-colors">
                    <Settings className="w-4 h-4" /> Impostazioni
                  </Link>
                )}
                {/* §525 — il codice a due passaggi: da ogni portale, anche dove non c'è un profilo */}
                <Link href="/sicurezza" onClick={() => setDropdownOpen(false)}
                  className="flex items-center gap-2 px-3 py-2 text-sm text-text-secondary hover:text-text-primary hover:bg-surface-hover rounded-xl transition-colors">
                  <ShieldCheck className="w-4 h-4" /> Codice a due passaggi
                </Link>
                <button onClick={handleLogout}
                  className="w-full flex items-center gap-2 px-3 py-2 text-sm text-error hover:bg-error/10 rounded-xl transition-colors">
                  <LogOut className="w-4 h-4" /> Esci
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
