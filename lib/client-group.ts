/**
 * §585 — due clienti, una sola anagrafica fiscale.
 *
 * Sartoria Condotti e Condotti & Co sono due clienti (brand, progetti, SMM, PED) ma una sola ragione sociale:
 * la fattura è una, l'accordo è uno. `clients.fiscal_parent_id` dice chi è il **capofila** — dove stanno
 * fatture e accordo — e l'altro cliente porta il suo lavoro. Un livello solo (lo garantisce un trigger).
 *
 * Perché non una tabella «gruppi»: due righe che si riconoscono per ragione sociale uguale non bastano a
 * decidere (un refuso le separa, un omonimo le unisce); il legame lo scrive una persona, e la ragione sociale
 * uguale serve solo a **suggerirlo**. Un numero attribuito a un cliente per assonanza è il più plausibile e
 * sbagliato (§ invarianti).
 */
export type ClienteGruppo = { id: string; fiscal_parent_id?: string | null; legal_name?: string | null; piva?: string | null }

/** i campi fiscali che il collegato eredita dal capofila */
export const CAMPI_FISCALI = ['legal_name', 'piva', 'fiscal_code', 'address', 'city', 'cap', 'country', 'sdi_code', 'pec'] as const

export const capofilaDi = <T extends ClienteGruppo>(c: T, tutti: T[]): T => tutti.find(x => x.id === c.fiscal_parent_id) ?? c

/** gli id del gruppo di un cliente: il capofila e i suoi collegati (il cliente stesso, se è solo, è un gruppo da uno) */
export function gruppoDi(id: string, tutti: ClienteGruppo[]): string[] {
  const c = tutti.find(x => x.id === id)
  if (!c) return [id]
  const capo = c.fiscal_parent_id ?? c.id
  return [capo, ...tutti.filter(x => x.fiscal_parent_id === capo).map(x => x.id)]
}
export const stessoGruppo = (a: string, b: string, tutti: ClienteGruppo[]) => a === b || gruppoDi(a, tutti).includes(b)

/** perché un collegamento non si può fare, o null se si può */
export function controllaCollegamento(figlio: string, capofila: string | null, tutti: ClienteGruppo[]): string | null {
  if (capofila === null) return null
  if (figlio === capofila) return 'Un cliente non può essere collegato a se stesso'
  const f = tutti.find(x => x.id === figlio), p = tutti.find(x => x.id === capofila)
  if (!f || !p) return 'Cliente non trovato'
  if (p.fiscal_parent_id) return 'Il capofila è già collegato a un altro cliente: scegli quello'
  if (tutti.some(x => x.fiscal_parent_id === figlio)) return 'Questo cliente è già capofila di altri: non può essere collegato a un altro'
  return null
}

const norm = (s: string | null | undefined) => (s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
/** i clienti che **sembrano** la stessa anagrafica (stessa P.IVA, o stessa ragione sociale): solo un suggerimento */
export function candidatiCapofila(figlio: ClienteGruppo, tutti: ClienteGruppo[]): string[] {
  const piva = norm(figlio.piva).replace(/ /g, ''), nome = norm(figlio.legal_name)
  return tutti.filter(x => x.id !== figlio.id && !x.fiscal_parent_id && (
    (piva && norm(x.piva).replace(/ /g, '') === piva) || (nome && norm(x.legal_name) === nome))).map(x => x.id)
}
