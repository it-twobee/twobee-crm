/**
 * §520 — il profilo di chi lavora con noi deve essere completo: nome e cognome
 * e un telefono raggiungibile. Quello che manca si dice, con il link dove si
 * scrive: non si blocca niente, ma ogni pagina lo ricorda finché non c'è.
 *
 * Gate: `npx tsx lib/profilo-completo.check.ts`.
 */
export type ProfiloMinimo = { full_name?: string | null; phone?: string | null }

export function datiMancanti(p: ProfiloMinimo | null | undefined): string[] {
  if (!p) return []
  const out: string[] = []
  if ((p.full_name ?? '').trim().split(/\s+/).filter(Boolean).length < 2) out.push('nome e cognome')
  if ((p.phone ?? '').replace(/[^\d]/g, '').length < 6) out.push('telefono')
  return out
}
