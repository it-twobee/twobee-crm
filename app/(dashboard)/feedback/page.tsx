import { createClient } from '@/lib/supabase/server'
import { getSessionUser, getSessionProfile } from '@/lib/auth'
import { redirect } from 'next/navigation'
import { isAdminRole, isSuperAdminRaw } from '@/lib/permissions'
import { FeedbackAdminClient } from '@/components/feedback/FeedbackAdminClient'
import { attachSubmittedImages } from '@/lib/feedback-attachments'
import type { FeedbackItem, FeedbackSection } from '@/components/feedback/types'

export const revalidate = 0

export default async function AdminFeedbackPage() {
  const user = await getSessionUser()
  if (!user) redirect('/login')
  const supabase = await createClient()

  const me = await getSessionProfile()
  if (!isAdminRole(me?.app_role) && !isSuperAdminRaw(me?.email, me?.app_role)) redirect('/dashboard')

  const [sectionsRes, feedbackRes, votesRes] = await Promise.all([
    supabase.from('workspace_sections').select('key, label').eq('is_active', true).order('sort_order'),
    supabase.from('feedback')
      .select('id, author_id, source_portal, kind, target_section_key, proposed_section_name, title, description, impact, status, admin_note, task_id, vote_count, created_at, author:profiles!feedback_author_id_fkey(full_name, avatar_url)')
      .order('vote_count', { ascending: false })
      .order('created_at', { ascending: false }),
    supabase.from('feedback_votes').select('feedback_id').eq('profile_id', user.id),
  ])

  const [{ data: staff }, { data: itRow }] = await Promise.all([
    supabase.from('profiles').select('id, full_name, app_role').eq('is_active', true).order('full_name'),
    supabase.from('profile_permissions').select('profile_id').eq('permission', 'is_it_manager').eq('granted', true).limit(1),
  ])
  const feedback = await attachSubmittedImages(supabase, (feedbackRes.data ?? []) as unknown as FeedbackItem[])

  return (
    <FeedbackAdminClient
      sections={(sectionsRes.data ?? []) as FeedbackSection[]}
      feedback={feedback}
      votedIds={(votesRes.data ?? []).map((v: { feedback_id: string }) => v.feedback_id)}
      staff={(staff ?? []).filter(p => !['client', 'guest', 'commerciale', 'smm'].includes(p.app_role ?? '')).map(p => ({ id: p.id as string, full_name: (p.full_name as string) ?? 'Senza nome', admin: isAdminRole(p.app_role) }))}
      itManagerId={(itRow ?? [])[0]?.profile_id ?? null}
    />
  )
}
