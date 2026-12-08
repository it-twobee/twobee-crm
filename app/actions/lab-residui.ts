'use server'

import { revalidatePath } from 'next/cache'
import { requireEconomicsAdmin } from '@/lib/economics-guard'
import { requireLabAdmin } from '@/lib/lab-guard'
import { createActorClient } from '@/lib/supabase/admin'

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/* §568 — «Questo residuo è spiegato»: una nota sul pezzo di movimento senza fattura (IVA rimborsata, quota di una distinta).
   Non tocca importi né raccordi. `note` vuota la toglie. */
export async function giustificaResiduo(txId: string, amount: number, note: string): Promise<{ ok: true } | { ok: false; errore: string }> {
  try {
    await requireLabAdmin()
    const actor = await requireEconomicsAdmin()
    const testo = String(note ?? '').trim().slice(0, 500)
    if (!uuid.test(String(txId))) return { ok: false, errore: 'Movimento non valido.' }
    const db = createActorClient(actor)
    if (!testo) {
      const { error } = await db.from('bank_residual_notes').delete().eq('tx_id', txId)
      if (error) return { ok: false, errore: 'Nota non rimossa. Riprova.' }
    } else {
      if (testo.length < 3) return { ok: false, errore: 'Scrivi il motivo del residuo.' }
      const { data: tx } = await db.from('bank_transactions').select('amount').eq('id', txId).maybeSingle()
      if (!tx || !Number.isFinite(amount) || amount <= 0 || amount >= Math.abs(Number(tx.amount))) return { ok: false, errore: 'Il residuo è cambiato: ricarica la pagina.' }
      const { error } = await db.from('bank_residual_notes').upsert({ tx_id: txId, amount: Math.round(amount * 100) / 100, note: testo, created_by: actor, created_at: new Date().toISOString() })
      if (error) return { ok: false, errore: ['42P01', 'PGRST205'].includes(error.code) ? 'Manca la migration dei residui giustificati.' : 'Nota non salvata. Riprova.' }
    }
    revalidatePath('/economics/raccordi')
    return { ok: true }
  } catch (e) {
    return { ok: false, errore: e instanceof Error ? e.message : 'Operazione non completata.' }
  }
}
