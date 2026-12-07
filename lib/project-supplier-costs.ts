import { textMatchesClient } from '@/lib/client-chain'
import type { CostActual, CostItem } from '@/lib/costs'

/**
 * I costi reali di un progetto: le **fatture ricevute** dei fornitori che il progetto ha in «Costi di consegna».
 * Il fornitore della voce è il collegamento — nessun importo digitato e nessuna riga di conto economico.
 * Un fornitore che lavora su più progetti non si può dividere a indovinare: la fattura resta «da attribuire»
 * e non entra nel costo di nessuno.
 */
export type ReceivedInvoice = { id: string; number: string; issuedOn: string; counterparty: string; taxable: number; sign: number; paidOn: string | null; excluded: boolean }

export function supplierCosts(
  projectId: string, month: string, invoices: ReceivedInvoice[], itemsOfAllProjects: Pick<CostItem, 'id' | 'project_id' | 'supplier' | 'is_active'>[],
): { actuals: CostActual[]; unassigned: ReceivedInvoice[] } {
  const supplierProjects = new Map<string, Set<string>>()
  for (const i of itemsOfAllProjects) {
    const s = (i.supplier ?? '').trim()
    if (!s || !i.project_id || !i.is_active) continue
    supplierProjects.set(s, (supplierProjects.get(s) ?? new Set()).add(i.project_id))
  }
  const actuals: CostActual[] = [], unassigned: ReceivedInvoice[] = []
  for (const inv of invoices) {
    if (inv.excluded || inv.issuedOn.slice(0, 7) !== month.slice(0, 7)) continue
    const hits = Array.from(supplierProjects.entries()).filter(([s]) => textMatchesClient(inv.counterparty, [s]))
    const projects = new Set(hits.flatMap(([, p]) => Array.from(p)))
    if (!projects.has(projectId)) continue
    if (projects.size > 1) { unassigned.push(inv); continue }
    const item = itemsOfAllProjects.find(i => i.project_id === projectId && i.is_active && hits.some(([s]) => s === (i.supplier ?? '').trim()))
    actuals.push({ id: inv.id, center_id: null, cost_item_id: item?.id ?? null, project_id: projectId, category: 'Subappalto', label: `${inv.counterparty} · ${inv.number}`, cost_type: 'V', budget: 0, actual: Math.round(inv.taxable * inv.sign * 100) / 100, paid: !!inv.paidOn })
  }
  return { actuals, unassigned }
}
