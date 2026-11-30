/**
 * §505 — i testi pronti del flusso e i link che li aprono.
 *
 * Il tool **non invia niente**: apre il programma di posta o WhatsApp con il
 * testo già scritto. Chi invia è una persona, e il passo si segna dopo.
 *
 * Gate: `npx tsx lib/sales-flusso.check.ts`.
 */
export type Modello = { oggetto: string; testo: string }
export type Modelli = { email: Modello; whatsapp: Modello }

export const SEGNAPOSTO = ['{nome}', '{azienda}', '{mio_nome}'] as const

export const MODELLI_BASE: Modelli = {
  email: {
    oggetto: 'TwoBee · presentazione per {azienda}',
    testo: 'Buongiorno {nome},\n\nsono {mio_nome} di TwoBee, società di consulenza digitale. Le scrivo dopo la richiesta arrivata per {azienda}, per presentarci e capire insieme di cosa ha bisogno.\n\nQuando le è più comodo sentirci per venti minuti?\n\nUn saluto,\n{mio_nome}',
  },
  whatsapp: {
    oggetto: '',
    testo: 'Buongiorno {nome}, sono {mio_nome} di TwoBee. Le ho inviato una email di presentazione per {azienda}: quando le è comodo sentirci?',
  },
}

export function compila(testo: string, dati: { nome?: string | null; azienda?: string | null; mioNome?: string | null }): string {
  const nome = (dati.nome ?? '').trim().split(/\s+/)[0] ?? ''
  return testo
    // senza nome si toglie anche lo spazio: «Buongiorno,» e non «Buongiorno ,»
    .replace(/( ?)\{nome\}/g, (_, spazio: string) => nome ? spazio + nome : '')
    .replace(/\{azienda\}/g, (dati.azienda ?? '').trim() || 'la sua azienda')
    .replace(/\{mio_nome\}/g, (dati.mioNome ?? '').trim())
}

/**
 * Il numero come lo vuole wa.me: solo cifre, con il prefisso. Un numero
 * italiano scritto senza prefisso lo prende; quello che non si riconosce torna
 * `null` — un messaggio al numero sbagliato è peggio di un bottone spento.
 */
export function numeroWhatsapp(telefono: string | null | undefined): string | null {
  const grezzo = (telefono ?? '').trim().replace(/^p:/i, '')
  if (!grezzo || /[a-z]/i.test(grezzo)) return null
  const cifre = grezzo.replace(/\D/g, '')
  const intero = grezzo.startsWith('+') ? cifre : cifre.startsWith('00') ? cifre.slice(2) : null
  if (intero !== null) return intero.length >= 8 && intero.length <= 15 ? intero : null
  if (/^3\d{8,9}$/.test(cifre)) return `39${cifre}`
  if (/^39[03]\d{7,10}$/.test(cifre)) return cifre
  if (/^0\d{5,10}$/.test(cifre)) return `39${cifre}`
  return null
}

export const linkWhatsapp = (numero: string, testo: string) =>
  `https://wa.me/${numero}?text=${encodeURIComponent(testo)}`

export const linkEmail = (email: string, oggetto: string, testo: string) =>
  `mailto:${encodeURIComponent(email.trim()).replace(/%40/g, '@')}?subject=${encodeURIComponent(oggetto)}&body=${encodeURIComponent(testo.replace(/\r?\n/g, '\r\n'))}`

export function problemiModelli(m: Modelli): string[] {
  const p: string[] = []
  if (!m.email.oggetto.trim()) p.push('Manca l’oggetto dell’email')
  if (m.email.oggetto.length > 200) p.push('L’oggetto è troppo lungo')
  for (const [nome, t] of [['email', m.email.testo], ['messaggio WhatsApp', m.whatsapp.testo]] as const) {
    if (!t.trim()) p.push(`Manca il testo ${nome === 'email' ? 'dell’email' : 'del messaggio'}`)
    if (t.length > 1500) p.push(`Il testo ${nome === 'email' ? 'dell’email' : 'del messaggio'} supera i 1500 caratteri: il link non si aprirebbe`)
    const ignoti = (t.match(/\{[^}]*\}/g) ?? []).filter(s => !(SEGNAPOSTO as readonly string[]).includes(s))
    if (ignoti.length) p.push(`Segnaposto sconosciuto: ${ignoti.join(', ')}`)
  }
  return p
}
