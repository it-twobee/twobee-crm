import { sumKnown, r2, type PayRow, type TaxMonth, type ExternalRow } from '@/lib/lab-resources-analytics'

/**
 * §577 — Il recap di Analytics: ogni sottocategoria con il suo totale, in un colpo d'occhio.
 * Somma solo ciò che si conosce; se un mese non ha il dato, la riga dice quanti mesi ne mancano (mai zero).
 */
export type RecapVoce = { chiave: string; titolo: string; spiega: string; importo: number | null; mancanti: number }
export type RecapTasse = { chiave: string; titolo: string; dovuto: number | null; versato: number | null; daVersare: number | null; mesiNonPagati: number }

const voce = (chiave: string, titolo: string, spiega: string, rows: PayRow[], f: (r: PayRow) => number | null): RecapVoce => ({
  chiave, titolo, spiega, importo: sumKnown(rows.map(f)), mancanti: rows.filter(r => f(r) == null).length,
})

export function recapInterni(rows: PayRow[]): RecapVoce[] {
  return [
    voce('lordo', 'Retribuzione lorda', 'Quello che il dipendente matura prima delle trattenute.', rows, r => r.gross),
    voce('netto', 'Netto in busta', 'Quello che arriva sul conto del dipendente.', rows, r => r.net),
    voce('irpef', 'IRPEF trattenuta', 'Imposta sul reddito trattenuta in busta e versata dall’azienda.', rows, r => r.irpef),
    voce('addizionali', 'Addizionali', 'Imposte regionali e comunali trattenute in busta.', rows, r => r.surcharges),
    voce('contributiDip', 'Contributi del dipendente', 'Quota INPS a carico del lavoratore, trattenuta in busta.', rows, r => r.employee),
    voce('contributiAzienda', 'Contributi dell’azienda', 'Quota INPS a carico nostro, sopra lo stipendio.', rows, r => r.employer),
    voce('inail', 'INAIL', 'Assicurazione infortuni, a carico nostro.', rows, r => r.inail),
    voce('tredicesima', 'Tredicesima pagata', 'La mensilità di dicembre.', rows, r => r.thirteenth),
    voce('quattordicesima', 'Quattordicesima pagata', 'La mensilità di giugno.', rows, r => r.fourteenth),
    voce('tfr', 'TFR maturato', 'Liquidazione che si accumula: si paga quando il rapporto finisce, non ora.', rows, r => r.tfr),
  ]
}

export function recapEsterni(rows: ExternalRow[]) {
  const t = (f: (r: ExternalRow) => number) => r2(rows.reduce((n, r) => n + f(r), 0))
  return [
    { chiave: 'imponibile', titolo: 'Compensi (imponibile)', spiega: 'Il valore del lavoro fatturato, IVA esclusa.', importo: t(r => r.taxable) },
    { chiave: 'iva', titolo: 'IVA in fattura', spiega: 'IVA che i professionisti ci addebitano.', importo: t(r => r.vat) },
    { chiave: 'ritenute', titolo: 'Ritenute d’acconto', spiega: 'Quota che trattieni al professionista e versi allo Stato.', importo: t(r => r.withholding) },
    { chiave: 'totale', titolo: 'Totale fatture', spiega: 'Quanto costano in tutto, ritenuta compresa.', importo: t(r => r.total) },
    { chiave: 'pagato', titolo: 'Già pagato', spiega: 'Quanto è uscito dal conto (raccordato in banca).', importo: t(r => r.paid) },
    { chiave: 'daPagare', titolo: 'Ancora da pagare', spiega: 'Quanto resta da pagare ai professionisti.', importo: t(r => r.open) },
  ]
}

export function recapTasse(months: TaxMonth[]): RecapTasse[] {
  const riga = (chiave: string, titolo: string, f: (m: TaxMonth) => number | null): RecapTasse => {
    const dovuto = sumKnown(months.map(f))
    const pagati = months.filter(m => m.state === 'pagato')
    const versato = pagati.length ? sumKnown(pagati.map(f)) : 0
    const aperti = months.filter(m => m.state !== 'pagato')
    return { chiave, titolo, dovuto, versato, daVersare: aperti.length ? sumKnown(aperti.map(f)) ?? 0 : 0, mesiNonPagati: aperti.length }
  }
  return [
    riga('irpef', 'Ritenute IRPEF', m => m.irpefF24),
    riga('inps', 'Contributi INPS', m => m.inpsF24),
    riga('inail', 'INAIL', m => m.inailF24),
    riga('crediti', 'Crediti compensati', m => m.creditsF24),
    riga('totale', 'Totale F24 del personale', m => m.f24Total),
  ]
}
