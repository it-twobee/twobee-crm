/**
 * §516 — il contesto di un brand da dare in pasto a un assistente AI: una
 * «memoria» in Markdown e dei prompt pronti. Il gestionale **non invia niente**
 * a nessuno: si copia o si scarica, e decide la persona dove incollarlo.
 */
import { CAMPI_BRIEF, type Brief } from './social-ped'

export type ContestoBrand = {
  brand: string; cliente: string; brief: Brief; approvato: boolean
  reference: { title: string; url: string; note: string }[]
  contributi: { text: string; source: string; verificato: boolean }[]
}

export function memoria(c: ContestoBrand): string {
  const righe = [`# Contesto brand: ${c.brand}`, c.cliente !== c.brand ? `Cliente: ${c.cliente}` : '',
    c.approvato ? 'Stato del brief: approvato.' : 'Stato del brief: NON ancora approvato, trattalo come bozza.', '']
  for (const [k, nome] of CAMPI_BRIEF) if ((c.brief[k] ?? '').trim()) righe.push(`## ${nome}`, c.brief[k]!.trim(), '')
  if (c.reference.length) righe.push('## Reference', ...c.reference.map(r => `- ${r.title}: ${r.url}${r.note ? ` — ${r.note}` : ''}`), '')
  const buoni = c.contributi.filter(x => x.verificato)
  if (buoni.length) righe.push('## Idee e segnali verificati', ...buoni.map(x => `- ${x.text} (fonte: ${x.source})`), '')
  return righe.filter((r, i, a) => r !== '' || a[i - 1] !== '').join('\n').trim() + '\n'
}

export const PROMPT_PRONTI: { chiave: string; nome: string; richiesta: string }[] = [
  { chiave: 'ped', nome: 'Idee per il PED del mese', richiesta: 'Proponi un piano editoriale mensile di 12 contenuti: per ognuno data indicativa, formato, apertura, messaggio, prova e invito all’azione.' },
  { chiave: 'reel', nome: 'Script di tre reel', richiesta: 'Scrivi tre script per reel da 30 secondi: hook nei primi tre secondi, sviluppo, prova concreta, invito all’azione, e le riprese necessarie.' },
  { chiave: 'adv', nome: 'Idee per video ADV', richiesta: 'Proponi cinque idee di video pubblicitari: hook, idea promozionale, CTA e che cosa girare.' },
  { chiave: 'copy', nome: 'Testi dei post', richiesta: 'Scrivi i testi di cinque post nel tono indicato, ognuno con un’apertura diversa e un invito all’azione.' },
]

export function prompt(c: ContestoBrand, richiesta: string): string {
  return `Sei un social media manager esperto. Usa solo le informazioni qui sotto; se un dato manca, chiedilo invece di inventarlo. Scrivi in italiano.\n\n${memoria(c)}\n---\nRichiesta: ${richiesta}\n`
}
