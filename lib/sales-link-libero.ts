/**
 * Il link d'invito «libero»: non è legato a un'email, la scrive chi lo apre.
 * L'invito ha bisogno di un'email, quindi nasce con un indirizzo segnaposto sul
 * dominio riservato `.invito`, che non esiste: alla registrazione viene
 * sostituito da quello vero. Si usa una volta sola e scade come gli altri.
 */
export const DOMINIO_LINK_LIBERO = 'link.invito'
export const emailSegnaposto = (casuale: string) => `libero-${casuale}@${DOMINIO_LINK_LIBERO}`
export const isLinkLibero = (email: string | null | undefined) => String(email ?? '').toLowerCase().endsWith(`@${DOMINIO_LINK_LIBERO}`)
export const emailValida = (e: unknown): e is string => typeof e === 'string' && e.length <= 200 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && !isLinkLibero(e)
