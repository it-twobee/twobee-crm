import { redirect } from 'next/navigation'
import { getSessionUser } from '@/lib/auth'
import { consensoDaChiedere } from '@/lib/privacy-server'
import { ConsensoClient } from '@/components/privacy/ConsensoClient'

export const dynamic = 'force-dynamic'

/* §524 — la pagina del consenso: si arriva qui dai layout quando la versione in
   vigore dell'informativa non è stata ancora accettata. Chi non ha niente da
   accettare torna dentro. */
export default async function ConsensoPage() {
  const user = await getSessionUser()
  if (!user) redirect('/login')
  const v = await consensoDaChiedere(user.id)
  if (!v) redirect('/')
  return <ConsensoClient version={v.version} informativa={v.informativa} consensi={v.consensi} />
}
