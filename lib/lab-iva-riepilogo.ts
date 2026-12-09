import type { VatQuarter } from '@/lib/lab-resources-analytics'

/**
 * §577 — L'IVA in cinque numeri e un calendario, per chi non fa il commercialista.
 * Legge i trimestri già calcolati da `vatQuarters` (saldo dalle fatture, versato dagli F24): nessun numero nuovo.
 * Un trimestre non ancora chiuso è una **stima** e si dice; un credito non è un debito.
 */
const r2 = (n: number) => Math.round(n * 100) / 100
const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000)
export const fineTrimestre = (key: string) => { const y = key.slice(0, 4), n = Number(key.slice(-1)); return `${y}-${['03-31', '06-30', '09-30', '12-31'][n - 1]}` }

export type IvaStato = 'versata' | 'scaduta' | 'da_versare' | 'in_corso' | 'a_credito' | 'a_zero'
export const IVA_STATI: Record<IvaStato, { label: string; tono: 'ok' | 'errore' | 'attenzione' | 'neutro' }> = {
  versata: { label: 'Versata', tono: 'ok' },
  scaduta: { label: 'Da versare · scaduta', tono: 'errore' },
  da_versare: { label: 'Da versare', tono: 'attenzione' },
  in_corso: { label: 'Trimestre in corso · stima', tono: 'neutro' },
  a_credito: { label: 'A credito: niente da versare', tono: 'ok' },
  a_zero: { label: 'Nulla da versare', tono: 'neutro' },
}

export type IvaRiga = { key: string; label: string; stato: IvaStato; importo: number; versato: number | null; scadenza: string; giorni: number; docIds: string[]; nota: string }
export type IvaRiepilogo = {
  versata: number; scadutaDaVersare: number; daVersare: number; inCorsoStima: number; aCredito: number
  prossima: IvaRiga | null; righe: IvaRiga[]
}

export function ivaRiepilogo(quarters: VatQuarter[], today: string): IvaRiepilogo {
  const righe: IvaRiga[] = quarters.map(q => {
    const aperto = fineTrimestre(q.key) >= today
    const stato: IvaStato = q.state === 'versata' ? 'versata'
      : aperto ? 'in_corso'
      : q.state === 'credito' ? 'a_credito' : q.state === 'a_zero' ? 'a_zero'
      : q.deadline < today ? 'scaduta' : 'da_versare'
    const importo = r2(Math.max(0, q.balance))
    const nota = stato === 'versata' ? `Versata con ${q.docIds.length === 1 ? 'un F24' : `${q.docIds.length} F24`}${q.gap != null && Math.abs(q.gap) >= 1 ? ` · scarto col calcolato ${r2(q.gap)} €` : ''}.`
      : stato === 'scaduta' ? `Era da versare entro il ${q.deadline} (${days(q.deadline, today)} giorni fa) e non risulta nessun F24 pagato.`
      : stato === 'da_versare' ? `Da versare entro il ${q.deadline}.`
      : stato === 'in_corso' ? 'Il trimestre non è chiuso: l’importo cambia con le nuove fatture.'
      : stato === 'a_credito' ? 'Le IVA sugli acquisti superano quelle sulle vendite: si riporta al trimestre dopo.' : 'Saldo nullo.'
    return { key: q.key, label: q.label, stato, importo: stato === 'versata' ? r2(q.paid ?? 0) : stato === 'a_credito' ? r2(-q.balance) : importo, versato: q.paid, scadenza: q.deadline, giorni: days(today, q.deadline), docIds: q.docIds, nota }
  }).sort((a, b) => b.key.localeCompare(a.key))
  const somma = (s: IvaStato) => r2(righe.filter(r => r.stato === s).reduce((n, r) => n + r.importo, 0))
  const prossima = righe.filter(r => r.stato === 'da_versare' || r.stato === 'in_corso').sort((a, b) => a.scadenza.localeCompare(b.scadenza))[0] ?? null
  return { versata: somma('versata'), scadutaDaVersare: somma('scaduta'), daVersare: somma('da_versare'), inCorsoStima: somma('in_corso'), aCredito: somma('a_credito'), prossima, righe }
}
