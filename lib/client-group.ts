/**
 * §586 — Cliente e brand.
 *
 * Il **Cliente** è la ragione sociale (`accounts`: anagrafica fiscale); il **brand** è l'attuale `clients`:
 * un Cliente ha uno o più brand, e ogni brand ha i suoi progetti, il suo SMM, il suo PED. Accordi e fatture
 * restano agganciati a un brand come sempre; il Cliente dice quali brand condividono la stessa anagrafica, e
 * un accordo può coprire i progetti di **tutti** i brand dello stesso Cliente (quote di §531, o parti uguali).
 *
 * Il legame lo scrive una persona: la ragione sociale o la P.IVA uguali servono solo a **suggerirlo**
 * (`candidatiCliente`). Un numero attribuito a un brand per assonanza è il più plausibile e sbagliato.
 */
export type BrandGruppo = { id: string; account_id?: string | null; legal_name?: string | null; piva?: string | null }
export type ClienteMacro = { id: string; legal_name?: string | null; piva?: string | null }

/** i campi fiscali: vivono nel Cliente e si riflettono sui brand (trigger della migration) */
export const CAMPI_FISCALI = ['legal_name', 'piva', 'fiscal_code', 'address', 'city', 'cap', 'country', 'sdi_code', 'pec', 'email_pec'] as const

/** gli id dei brand dello stesso Cliente (lui compreso; un brand senza Cliente noto è un gruppo da uno) */
export function gruppoDi(id: string, tutti: BrandGruppo[]): string[] {
  const b = tutti.find(x => x.id === id)
  if (!b?.account_id) return [id]
  return tutti.filter(x => x.account_id === b.account_id).map(x => x.id)
}
export const stessoGruppo = (a: string, b: string, tutti: BrandGruppo[]) => a === b || gruppoDi(a, tutti).includes(b)

export type FattiBrand = { haAccordi: boolean; haFatture: boolean }
/**
 * perché un brand non si può spostare nel Cliente indicato, o null se si può.
 * Chi ha già accordi o fatture non si sposta: porterebbe con sé numeri agganciati a un'altra anagrafica.
 */
export function controllaSpostamento(brand: string, cliente: string, tutti: BrandGruppo[], fatti: FattiBrand, pivaCliente: string | null): string | null {
  const b = tutti.find(x => x.id === brand)
  if (!b) return 'Brand non trovato'
  if (b.account_id === cliente) return 'Il brand è già in questo Cliente'
  if (fatti.haAccordi || fatti.haFatture) return 'Questo brand ha già accordi o fatture: spostarlo li lascerebbe sull’anagrafica sbagliata. Spostali prima, oppure sposta l’altro brand qui'
  const norm = (v: string | null | undefined) => (v ?? '').replace(/\s+/g, '').toLowerCase()
  if (norm(b.piva) && norm(pivaCliente) && norm(b.piva) !== norm(pivaCliente)) return 'La partita IVA è diversa da quella del Cliente: non sono la stessa società'
  return null
}

const norm = (s: string | null | undefined) => (s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
/** i Clienti che **sembrano** la stessa anagrafica del brand (stessa P.IVA o ragione sociale): solo un suggerimento */
export function candidatiCliente(brand: BrandGruppo, clienti: ClienteMacro[]): string[] {
  const piva = norm(brand.piva).replace(/ /g, ''), nome = norm(brand.legal_name)
  return clienti.filter(c => c.id !== brand.account_id && (
    (piva && norm(c.piva).replace(/ /g, '') === piva) || (nome && norm(c.legal_name) === nome))).map(c => c.id)
}
