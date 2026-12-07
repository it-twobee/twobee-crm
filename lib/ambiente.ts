/**
 * La copia di TEST di TwoBee OS: stesso codice, **database e archivio file
 * separati**. Là entra solo il super admin, e ogni pagina lo dichiara.
 * Si accende con `NEXT_PUBLIC_AMBIENTE=test` (variabile di build); senza, non
 * cambia niente. Procedura: `docs/ambiente-test.md`.
 */
import { isSuperAdminRaw } from './permissions'

export const eTest = (valore: string | undefined = process.env.NEXT_PUBLIC_AMBIENTE) => valore === 'test'
export const ammessoInTest = (p: { email?: string | null; app_role?: string | null } | null | undefined) =>
  !!p && isSuperAdminRaw(p.email, p.app_role)
