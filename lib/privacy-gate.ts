import 'server-only'
import { redirect } from 'next/navigation'
import { consensoDaChiedere } from '@/lib/privacy-server'

/** §524 — dai layout: chi non ha accettato la versione in vigore va a `/consenso` */
export async function richiediConsenso(profileId: string | undefined | null): Promise<void> {
  if (!profileId) return
  if (await consensoDaChiedere(profileId)) redirect('/consenso')
}
