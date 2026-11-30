import { createAdminClient } from '@/lib/supabase/admin'
import { MODELLI_BASE, type Modelli } from './sales-messaggi'

/** §505 — solo server. Senza tabella o senza righe valgono i testi di partenza. */
export async function leggiModelli(): Promise<Modelli> {
  const { data } = await createAdminClient().from('sales_messaggi').select('chiave, oggetto, testo')
  const righe = new Map((data ?? []).map(r => [r.chiave as string, r as { oggetto: string; testo: string }]))
  const di = (k: keyof Modelli) => {
    const r = righe.get(k)
    return r ? { oggetto: r.oggetto, testo: r.testo } : MODELLI_BASE[k]
  }
  return { email: di('email'), whatsapp: di('whatsapp') }
}
