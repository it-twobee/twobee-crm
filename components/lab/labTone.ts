export const TONO = {
  ok: 'bg-success-dim text-success',
  errore: 'bg-error-dim text-error',
  attenzione: 'bg-warning-dim text-warning',
  neutro: 'bg-surface-hover text-text-secondary',
} as const
export type Tono = keyof typeof TONO
