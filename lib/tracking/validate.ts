import { TrackingError } from './errors'
import { ARCHETYPE_VALUES, STATUS_VALUES, type Archetype, type TrackingStatus } from './vocab'

/** Normalizza quello che scrive l'utente: "sito.it" → "https://sito.it/". Vuoto resta vuoto. */
export function normalizeUrl(input: unknown): string {
  const raw = String(input ?? '').trim()
  if (!raw) return ''
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`
  let url: URL
  try {
    url = new URL(withScheme)
  } catch {
    throw new TrackingError(400, `URL non valido: ${raw}`)
  }
  if (!/^https?:$/.test(url.protocol)) throw new TrackingError(400, 'Sono ammessi solo indirizzi http o https')
  return url.toString()
}

export function parseArchetype(value: unknown): Archetype | null {
  const v = value === '' || value === null || value === undefined ? null : String(value).trim()
  if (v !== null && !ARCHETYPE_VALUES.includes(v as Archetype)) throw new TrackingError(400, `Archetipo non valido: ${v}`)
  return v as Archetype | null
}

export function parseStatus(field: string, value: unknown): TrackingStatus {
  const v = String(value ?? '').trim()
  if (!STATUS_VALUES.includes(v as TrackingStatus)) throw new TrackingError(400, `Stato non valido per ${field}: ${v}`)
  return v as TrackingStatus
}

export function parseGtmContainerId(value: unknown): string {
  const v = String(value ?? '').trim()
  if (!v) return ''
  if (!/^GTM-[A-Z0-9]{6,}$/i.test(v)) throw new TrackingError(400, 'ID container GTM non valido (formato atteso: GTM-XXXXXXX)')
  return v.toUpperCase()
}

/** Il Pixel ID è numerico: un valore sbagliato farebbe fallire il QA ogni giorno. */
export function parseMetaPixelId(value: unknown): string {
  const v = String(value ?? '').replace(/\s+/g, '')
  if (v && !/^\d{8,20}$/.test(v)) throw new TrackingError(400, 'Pixel ID Meta non valido: sono solo cifre (es. 1234567890123456)')
  return v
}

/** L'ID che il tag installa sul sito: il numero della property va nell'altro campo. */
export function parseGa4MeasurementId(value: unknown): string {
  const v = String(value ?? '').replace(/\s+/g, '').toUpperCase()
  if (v && /^(PROPERTIES\/)?\d+$/.test(v)) {
    throw new TrackingError(400, 'Questo è il Property ID GA4: qui serve l\'ID misurazione, che inizia con G- (es. G-ABC123DEF4)')
  }
  if (v && !/^G-[A-Z0-9]{6,}$/.test(v)) {
    throw new TrackingError(400, 'ID misurazione GA4 non valido (formato atteso: G-XXXXXXXXXX)')
  }
  return v
}

export const text = (value: unknown, max = 500): string => String(value ?? '').trim().slice(0, max)
