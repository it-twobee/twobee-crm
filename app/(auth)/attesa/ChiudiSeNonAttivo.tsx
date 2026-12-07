'use client'

import { useEffect } from 'react'
import { createClient } from '@/lib/supabase/client'

/** chi non è ancora attivo non resta con una sessione aperta; chi lo è non viene toccato */
export function ChiudiSeNonAttivo() {
  useEffect(() => {
    const supabase = createClient()
    void (async () => {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return
      const { data: p } = await supabase.from('profiles').select('is_active').eq('id', user.id).maybeSingle()
      if (p?.is_active === false) await supabase.auth.signOut()
    })()
  }, [])
  return null
}
