export const archiveUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export type ArchiveInvoiceDraft = {
  number: string; supplier: string; vatId: string; date: string; due: string
  currency: string; net: string; vat: string; total: string; reference: string; kind: 'TD01' | 'TD04' | 'TD05' | 'RICEVUTA_OCCASIONALE'
  taxCode?: string; withholding?: string; stamp?: string; payable?: string
}
export const emptyArchiveInvoice: ArchiveInvoiceDraft = {
  number: '', supplier: '', vatId: '', date: '', due: '', currency: '', net: '', vat: '', total: '', reference: '', kind: 'TD01',
  taxCode: '', withholding: '', stamp: '', payable: '',
}

const months: Record<string, string> = {
  gennaio: '01', febbraio: '02', marzo: '03', aprile: '04', maggio: '05', giugno: '06',
  luglio: '07', agosto: '08', settembre: '09', ottobre: '10', novembre: '11', dicembre: '12',
  january: '01', february: '02', march: '03', april: '04', may: '05', june: '06',
  july: '07', august: '08', september: '09', october: '10', november: '11', december: '12',
}
const monthNumber = (word: string) => months[word.toLowerCase()] ?? Object.entries(months).find(([name]) => name.startsWith(word.toLowerCase()))?.[1]
function localDate(text: string) {
  const numeric = text.match(/^(\d{2})\/(\d{2})\/(\d{4})/)
  if (numeric) return `${numeric[3]}-${numeric[2]}-${numeric[1]}`
  const it = text.match(/^(\d{1,2}) ([a-z]+) (\d{4})/i)
  const en = text.match(/^([a-z]+) (\d{1,2}), (\d{4})/i)
  const month = it ? monthNumber(it[2]) : en ? monthNumber(en[1]) : undefined
  return month ? `${it?.[3] ?? en?.[3]}-${month}-${(it?.[1] ?? en?.[2] ?? '').padStart(2, '0')}` : ''
}

const euroAmount = /(?:\d[\d.]*,\d{2}|\d[\d,]*\.\d{2})/
function decimal(value?: string) {
  if (!value) return ''
  return value.lastIndexOf(',') > value.lastIndexOf('.') ? value.replaceAll('.', '').replace(',', '.') : value.replaceAll(',', '')
}


/* §549 — Il lettore generico. I lettori per fornitore (Meta, Anthropic, Canva, Slack, Regus) conoscono il loro
   layout riga per riga; per tutti gli altri — Asana, e qualunque fornitore nuovo — si cercano le etichette che
   ogni fattura o ricevuta porta, in italiano e in inglese: numero, data, imponibile, IVA, totale, riferimento
   di addebito, partita IVA. Un campo che non si trova resta vuoto: sono suggerimenti da controllare sul PDF. */
const KNOWN_SUPPLIERS: [RegExp, string][] = [
  [/\bAsana,? (?:Inc\.?|Ireland(?: Limited| Ltd\.?)?|Limited)/i, ''], [/\bAsana\b/i, 'Asana, Inc.'],
  [/\bOpenAI,? (?:Ireland Limited|LLC|OpCo)/i, ''], [/\bMicrosoft (?:Ireland Operations Limited|Corporation)/i, ''],
  [/\bAmazon Web Services EMEA SARL\b/i, ''], [/\bAdobe Systems Software Ireland\b/i, ''], [/\bNotion Labs,? Inc\.?/i, ''],
  [/\bAtlassian\b[\w .,]*(?:Pty|B\.V\.|Inc)\.?/i, ''], [/\bFigma,? Inc\.?/i, ''], [/\bZoom Video Communications,? Inc\.?/i, ''],
  [/\bHubSpot Ireland Limited\b/i, ''], [/\bDropbox (?:International Unlimited Company|Inc\.?)/i, ''],
]
function amountAfter(text: string, labels: string[], pick: 'first' | 'last' = 'first') {
  for (const label of labels) {
    const all = Array.from(text.matchAll(new RegExp(`\\b${label}\\b[^0-9A-Za-z]{0,6}(?:EUR|USD|GBP|€|\\$|£)?\\s*(${euroAmount.source})\\s*(?:EUR|USD|GBP|€|\\$|£)?`, 'gi')))
    const hit = pick === 'last' ? all[all.length - 1] : all[0]
    if (hit) return decimal(hit[1])
  }
  return ''
}
function anyDate(text: string) {
  const iso = text.match(/\b(\d{4})-(\d{2})-(\d{2})\b/)
  if (iso) return iso[0]
  const dmy = text.match(/\b(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})\b/)
  if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`
  return localDate(text.trim().replace(/^[:\s]+/, '').replace(/(\d)(st|nd|rd|th)\b/i, '$1'))
}
function dateAfter(text: string, labels: string[]) {
  for (const label of labels) {
    const m = text.match(new RegExp(`\\b${label}\\b\\s*[:\\-]?\\s*([A-Za-z0-9][A-Za-z0-9,./\\- ]{5,24})`, 'i'))
    if (m) { const d = anyDate(m[1]); if (d) return d }
  }
  return ''
}
export function suggestGenericInvoice(raw: string): ArchiveInvoiceDraft {
  const text = raw.replace(/\s+/g, ' ').trim()
  const draft = { ...emptyArchiveInvoice }
  for (const [pattern, canonical] of KNOWN_SUPPLIERS) { const m = text.match(pattern); if (m) { draft.supplier = canonical || m[0].replace(/\s+/g, ' ').trim(); break } }
  draft.number = text.match(/\b(?:invoice|receipt|fattura|ricevuta|document|documento)\s*(?:number|no\.?|n°|nr\.?|num\.?|numero|n\.?|#)\s*[:#]?\s*([A-Z0-9][A-Z0-9\-/_.]{2,30})/i)?.[1]?.replace(/[.,;]+$/, '') ?? ''
  draft.date = dateAfter(text, ['invoice date', 'date of issue', 'issue date', 'data fattura', 'data documento', 'data emissione', 'date paid', 'payment date', 'data pagamento', 'date', 'data'])
  draft.due = dateAfter(text, ['due date', 'date due', 'data scadenza', 'scadenza', 'payment due'])
  const total = amountAfter(text, ['grand total', 'total amount', 'amount paid', 'total paid', 'total due', 'amount due', 'totale documento', 'totale fattura', 'importo totale', 'totale', 'total'], 'last')
  const net = amountAfter(text, ['total excluding tax', 'total excl\\. tax', 'subtotal', 'net amount', 'taxable amount', 'totale imponibile', 'imponibile', 'subtotale'])
  let vat = amountAfter(text, ['vat amount', 'tax amount', 'total tax', 'iva', 'vat', 'tax'])
  if (total && net && (!vat || Math.abs(Number(net) + Number(vat) - Number(total)) > 0.01)) {
    const implied = Math.round((Number(total) - Number(net)) * 100) / 100
    vat = implied >= 0 ? implied.toFixed(2) : vat
  }
  Object.assign(draft, { total, net, vat })
  const currency = /(?:\bEUR\b|€)/.test(text) ? 'EUR' : /(?:\bUSD\b|\$)/.test(text) ? 'USD' : /(?:\bGBP\b|£)/.test(text) ? 'GBP' : ''
  draft.currency = total ? currency : ''
  draft.vatId = text.match(/\b(?:VAT|P\.?\s*IVA|Partita IVA|Tax ID|VAT Reg(?:istration)?\.? No\.?)\s*(?:number|no\.?|id)?\s*[:#]?\s*([A-Z]{2}\s?[A-Z0-9]{8,12})\b/i)?.[1]?.replace(/\s+/g, '') ?? ''
  draft.reference = text.match(/\b(?:mandate(?: reference| id)?|mandato|sdd(?: core)?|reference|riferimento|rif\.?)\s*(?:number|id)?\s*[:#]?\s*([A-Za-z0-9]{8,24})\b/i)?.[1] ?? ''
  if (/credit note|nota di credito/i.test(text)) draft.kind = 'TD04'
  return draft
}

/** Suggerimenti da controllare sul PDF. Un campo assente rimane vuoto. */
export function suggestArchivedInvoice(raw: string) {
  const text = raw.replace(/\s+/g, ' ').trim()
  const value = (pattern: RegExp) => text.match(pattern)?.[1] ?? ''
  const draft = { ...emptyArchiveInvoice }
  if (/Meta Platforms Ireland Limited/i.test(text)) {
    if (/Operazione non riuscita|Pagamento non riuscito/i.test(text)) return { draft, blocked: 'Il PDF riporta un tentativo di pagamento non riuscito.' }
    const total = decimal(value(new RegExp(`Pagamento effettuato\\s+(${euroAmount.source})\\s*€`, 'i')))
    Object.assign(draft, {
      supplier: 'Meta Platforms Ireland Limited', vatId: value(/VAT Reg\. No\.\s*(IE[A-Z0-9]+)/i),
      number: value(/Num\. fattura\s+(FBADS-[\d-]+)/i), date: localDate(value(/Data pagamento\/fattura\s+(\d{1,2} [a-z]+ \d{4})/i)),
      currency: total ? 'EUR' : '', total,
      reference: value(/Numero di riferimento:\s*([A-Z0-9]+)/i),
    })
    if (total && /articolo 196|Article 196/i.test(text)) {
      draft.net = total
      draft.vat = '0'
    }
  } else if (/Anthropic,? PBC/i.test(text)) {
    const euroAfter = (label: string) => decimal(value(new RegExp(`\\b${label}\\s*€\\s*(${euroAmount.source})`, 'i')))
    const total = euroAfter('Total')
    const net = euroAfter('Total excluding tax') || euroAfter('Subtotal')
    const tax = decimal(value(new RegExp(`VAT - .*?€\\s*(${euroAmount.source})\\s+Total\\s*€`, 'i')))
    const date = (label: string) => localDate(value(new RegExp(`${label}\\s*:?[ ]*([a-z]+ \\d{1,2}, \\d{4})`, 'i')))
    Object.assign(draft, {
      supplier: 'Anthropic, PBC',
      vatId: value(/VAT Registration EU VAT\s*[:\x00]\s*(IE[A-Z0-9]+)/i),
      number: (text.match(/Invoice number\s*:?\s*([A-Z0-9]+)\s*[-\x00]\s*(\d+)\b/i)?.slice(1).join('-') ?? ''),
      date: date('Date of issue') || date('Date paid'),
      due: date('Date due'), currency: total ? 'EUR' : '', total, net,
      vat: tax || (total && net && Number(total) === Number(net) ? '0' : ''),
      reference: text.match(/Receipt number\s*:?\s*(\d{4})\s*[-\x00]\s*(\d{4})\s*[-\x00]\s*(\d{4})\b/i)?.slice(1).join('-') ?? '',
    })
  } else if (/Canva Pty Ltd/i.test(text)) {
    const totals = text.match(new RegExp(`\\bTotal\\s+(${euroAmount.source})\\s+(${euroAmount.source})\\s+EUR\\s+(${euroAmount.source})`, 'i'))
    Object.assign(draft, {
      supplier: 'Canva Pty Ltd', vatId: value(/SaaS:\s*(EU\d+)/i),
      number: value(/Invoice\s*#:\s*([\d-]+)/i), date: localDate(value(/Invoice date:\s*([a-z]+ \d{1,2}, \d{4})/i)),
      currency: totals ? 'EUR' : '', net: decimal(totals?.[1]), vat: decimal(totals?.[2]), total: decimal(totals?.[3]),
    })
    draft.reference = draft.number.replace(/-1$/, '')
  } else if (/Slack Technologies Limited/i.test(text)) {
    const euroAfter = (label: string) => decimal(value(new RegExp(`\\b${label}\\s+(${euroAmount.source})\\s*€`, 'i')))
    const total = euroAfter('Totale')
    const net = euroAfter('Subtotale')
    const reverse = /inversione contabile|reverse charge/i.test(text)
    Object.assign(draft, {
      supplier: 'Slack Technologies Limited', vatId: value(/\bIE VAT\s+(IE[A-Z0-9]+)/i),
      number: text.match(/Numero fattura\s+(SBIE)[\s\x00-]*(\d+)/i)?.slice(1).join('-') ?? '',
      date: localDate(value(/Data di pagamento\s+(\d{1,2} [a-z]+ \d{4})/i)),
      currency: total ? 'EUR' : '', total, net,
      vat: total && net && reverse && Number(total) === Number(net) ? '0' : '',
      reference: text.match(/Numero ricevuta\s+(\d{4})[\s\x00-]+(\d{4})[\s\x00-]+(\d{4})\b/i)?.slice(1).join('-') ?? '',
    })
  } else if (/Asana, Inc\./i.test(text)) {
    // «Customer Invoice» di Asana: le etichette stanno in colonna e i valori sotto, nello stesso ordine
    const number = value(/\b(INVEU\d+)\b/)
    const head = text.match(/\bINVEU\d+\s+([a-z]{3,9} \d{1,2}, \d{4})\s+([A-Z]{3})\s+.+?\s+([a-z]{3,9} \d{1,2}, \d{4})\s+Date\b/i)
    const sums = text.match(new RegExp(`Subtotal:\\s*Tax:\\s*Total:\\s*Payment Due:\\s*(${euroAmount.source})\\s+(${euroAmount.source})\\s+(${euroAmount.source})`, 'i'))
    Object.assign(draft, {
      supplier: 'Asana, Inc.', vatId: value(/OSS TRN:\s*(EU\d+)/i), number,
      date: localDate(head?.[1] ?? ''), due: localDate(head?.[3] ?? ''), currency: sums ? (head?.[2] ?? 'EUR').toUpperCase() : '',
      net: decimal(sums?.[1]), vat: decimal(sums?.[2]), total: decimal(sums?.[3]),
      reference: value(/\b(PEU\d+)\b/),
    })
  } else if (/Google Cloud Italy S\.r\.l\./i.test(text)) {
    // due layout della stessa fattura: l'originale via Tungsten (date numeriche) e il «riepilogo» di Google (mesi abbreviati)
    const number = value(/\bNumero fattura:?\s*(GCITD\d+)/i) || value(/\b(GCITD\d+)\b/)
    const date = localDate(value(/\bData fattura\s+(\d{2}\/\d{2}\/\d{4})/i))
      || localDate(value(/\bGCITD\d+\s*\.{4,}\s*GCITD\d+\s*\.{4,}\s*(\d{1,2} [a-z]{3,9} \d{4})/i))
    const tungsten = text.match(new RegExp(`Valore imponibile\\s+(${euroAmount.source})\\s+Imposta\\s+(${euroAmount.source})\\s+Importo totale\\s+(${euroAmount.source})`, 'i'))
    const summary = text.match(new RegExp(`Totale in EUR\\s+(${euroAmount.source})\\s*€\\s+(${euroAmount.source})\\s*€\\s+(${euroAmount.source})\\s*€`, 'i'))
    const sums = tungsten ?? summary
    const vatId = value(/Partita IVA fornitore\s+(IT\d{11})/i) || (value(/Italy\s+Partita IVA:\s*(\d{11})\b/i) ? `IT${value(/Italy\s+Partita IVA:\s*(\d{11})\b/i)}` : '')
    Object.assign(draft, {
      supplier: 'Google Cloud Italy S.r.l.', vatId, number, date,
      currency: sums ? 'EUR' : '', net: decimal(sums?.[1]), vat: decimal(sums?.[2]), total: decimal(sums?.[3]),
    })
  } else if (/Regus Business Centres Italia/i.test(text)) {
    const total = decimal(value(new RegExp(`Totale \\(IVA incl\\.\\)\\s*€\\s*(${euroAmount.source})`, 'i')))
    const net = decimal(value(new RegExp(`Totale \\(IVA escl\\.\\)\\s*€\\s*(${euroAmount.source})`, 'i')))
    Object.assign(draft, {
      supplier: 'Regus Business Centres Italia Srl', vatId: value(/Gruppo IVA\s*:\s*(IT\d{11})\b/i),
      number: value(/(8493-\d{2}-\d+INV)/i), date: localDate(value(/Data fattura:\s*(\d{1,2} [a-z]+ \d{4})/i)),
      due: localDate(value(/Data di scadenza:\s*(\d{1,2} [a-z]+ \d{4})/i)),
      currency: total ? 'EUR' : '', total, net, vat: total && net ? (Number(total) - Number(net)).toFixed(2) : '',
    })
  }
  // nessun lettore per fornitore l'ha riconosciuto: si prova con le etichette comuni a ogni fattura
  if (!draft.supplier && !draft.number && !draft.total) Object.assign(draft, suggestGenericInvoice(raw))
  if (/prestazion[ei]\s+(?:di\s+lavoro\s+)?occasional[ei]|lavoro autonomo occasionale/i.test(text)) draft.kind = 'RICEVUTA_OCCASIONALE'
  return { draft, blocked: null }
}

export function parseArchiveInvoice(input: ArchiveInvoiceDraft) {
  const date = (text: string) => /^\d{4}-\d{2}-\d{2}$/.test(text)
    && Number.isFinite(Date.parse(text)) && new Date(text).toISOString().slice(0, 10) === text
  const amount = (text: string) => {
    if (!/^\d{1,9}(?:[.,]\d{1,2})?$/.test(text.trim())) throw Error('Indica imponibile, IVA e totale, anche quando l’IVA è zero.')
    return Number(text.replace(',', '.'))
  }
  const number = input.number.trim(), supplier = input.supplier.trim(), vatId = input.vatId.replace(/\s+/g, '').toUpperCase()
  const currency = input.currency.trim().toUpperCase(), reference = input.reference.trim()
  if (!number || number.length > 120 || !supplier || supplier.length > 250) throw Error('Controlla numero e fornitore.')
  if (vatId && !/^[A-Z0-9]{5,30}$/.test(vatId)) throw Error('Controlla l’identificativo fiscale del fornitore.')
  if (!date(input.date) || input.due && !date(input.due) || !/^[A-Z]{3}$/.test(currency)) throw Error('Controlla date e valuta del documento.')
  if (!['TD01', 'TD04', 'TD05', 'RICEVUTA_OCCASIONALE'].includes(input.kind) || reference.length > 120 || /[\r\n]/.test(reference)) throw Error('Controlla tipo e riferimento del documento.')
  const taxCode = (input.taxCode ?? '').replace(/\s+/g, '').toUpperCase()
  if (taxCode && !/^[A-Z0-9]{11,16}$/.test(taxCode)) throw Error('Controlla il codice fiscale del prestatore.')
  const occasional = input.kind === 'RICEVUTA_OCCASIONALE'
  if (occasional && !taxCode) throw Error('La ricevuta occasionale richiede il codice fiscale del prestatore.')
  if (occasional && [input.withholding, input.stamp, input.payable].some(v => v == null || v.trim() === '')) throw Error('Verifica ritenuta, bollo incluso nel totale e netto da pagare sul documento, anche se zero.')
  const net = amount(input.net), vat = amount(input.vat), total = amount(input.total)
  const withholding = input.withholding?.trim() ? amount(input.withholding) : 0
  const stamp = input.stamp?.trim() ? amount(input.stamp) : 0
  if (occasional && vat !== 0) throw Error('La ricevuta occasionale con IVA richiede una verifica del tipo di documento.')
  if (Math.abs(Math.round((net + vat + stamp - total) * 100)) > 1) throw Error('Compenso/imponibile, IVA e bollo addebitato devono quadrare con il totale lordo.')
  if (withholding > total) throw Error('La ritenuta non può superare il totale lordo.')
  const payable = input.payable?.trim() ? amount(input.payable) : Math.round((total - withholding) * 100) / 100
  if (Math.abs(Math.round((total - withholding - payable) * 100)) > 1) throw Error('Totale lordo meno ritenuta deve coincidere con il netto da pagare.')
  return { number, supplier, vatId, taxCode, currency, reference, net, vat, total, withholding, stamp, payable, date: input.date, due: input.due || null, kind: input.kind }
}
