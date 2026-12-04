/**
 * Un .xlsx minimo, scritto a mano: un file zip di XML. Niente libreria in più —
 * `yazl` c'è già per gli zip delle cartelle — perché serve solo tabella,
 * intestazione ferma, filtri, importi e date. Le stringhe sono «inline», quindi
 * un testo che comincia con `=` resta testo e non diventa mai una formula.
 *
 * Gate: `npx tsx lib/lab-export-commercialista.check.ts`.
 */
import { ZipFile } from 'yazl'
import type { ExportSheet } from '@/lib/lab-export-commercialista'

const esc = (s: string) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const col = (n: number) => { let s = ''; for (let i = n + 1; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s; return s }
/** giorni dal 30/12/1899, come Excel */
const serial = (iso: string) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso); return m ? Math.round((Date.UTC(+m[1], +m[2] - 1, +m[3]) - Date.UTC(1899, 11, 30)) / 86400000) : null }
const STYLE = { head: 1, money: 2, date: 3, wrap: 4, title: 5 }

function sheetXml(s: { columns: ExportSheet['columns']; rows: ExportSheet['rows'] }, opts: { filter: boolean; widths?: number[] }): string {
  const cell = (r: number, c: number, v: string | number | null, style?: number) => {
    const ref = `${col(c)}${r}`, st = style ? ` s="${style}"` : ''
    if (v == null || v === '') return ''
    return typeof v === 'number' ? `<c r="${ref}"${st}><v>${v}</v></c>` : `<c r="${ref}" t="inlineStr"${st}><is><t xml:space="preserve">${esc(v)}</t></is></c>`
  }
  const widths = opts.widths ?? s.columns.map((c, i) => Math.min(60, Math.max(10, c.title.length + 2, ...s.rows.slice(0, 400).map(r => String(r[i] ?? '').length + 2))))
  let body = `<row r="1">${s.columns.map((c, i) => cell(1, i, c.title, STYLE.head)).join('')}</row>`
  s.rows.forEach((row, ri) => {
    const r = ri + 2
    body += `<row r="${r}">${s.columns.map((c, i) => {
      const v = row[i]
      if (c.kind === 'date' && typeof v === 'string') { const d = serial(v); return d == null ? cell(r, i, v) : cell(r, i, d, STYLE.date) }
      return cell(r, i, v, c.kind === 'money' && typeof v === 'number' ? STYLE.money : undefined)
    }).join('')}</row>`
  })
  const last = `${col(s.columns.length - 1)}${s.rows.length + 1}`
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">`
    + `<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>`
    + `<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>`
    + `<sheetData>${body}</sheetData>${opts.filter && s.rows.length ? `<autoFilter ref="A1:${last}"/>` : ''}</worksheet>`
}

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">`
  + `<numFmts count="2"><numFmt numFmtId="164" formatCode="#,##0.00;[Red]-#,##0.00"/><numFmt numFmtId="165" formatCode="dd/mm/yyyy"/></numFmts>`
  + `<fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><b/><sz val="13"/><name val="Calibri"/></font></fonts>`
  + `<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1F3864"/></patternFill></fill></fills>`
  + `<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>`
  + `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>`
  + `<cellXfs count="6"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>`
  + `<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>`
  + `<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>`
  + `<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>`
  + `<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>`
  + `<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`

/** la prima pagina («Leggimi») è fatta di righe di testo; le altre sono le tabelle */
export async function xlsxBytes(notes: string[], sheets: ExportSheet[]): Promise<Buffer> {
  const all = [{ name: 'Leggimi' }, ...sheets.map(s => ({ name: s.name }))]
  const zip = new ZipFile()
  const add = (name: string, xml: string) => zip.addBuffer(Buffer.from(xml, 'utf8'), name)
  add('[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${all.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`)
  add('_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`)
  add('xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${all.map((s, i) => `<sheet name="${esc(s.name.slice(0, 31))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`)
  add('xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${all.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${all.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`)
  add('xl/styles.xml', STYLES)
  const lines = notes.map((n, i) => `<row r="${i + 1}"><c r="A${i + 1}" t="inlineStr" s="${i === 0 ? STYLE.title : STYLE.wrap}"><is><t xml:space="preserve">${esc(n)}</t></is></c></row>`).join('')
  add('xl/worksheets/sheet1.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols><col min="1" max="1" width="140" customWidth="1"/></cols><sheetData>${lines}</sheetData></worksheet>`)
  sheets.forEach((s, i) => add(`xl/worksheets/sheet${i + 2}.xml`, sheetXml(s, { filter: true })))
  zip.end()
  const chunks: Buffer[] = []
  for await (const c of zip.outputStream as AsyncIterable<Buffer>) chunks.push(c)
  return Buffer.concat(chunks)
}
