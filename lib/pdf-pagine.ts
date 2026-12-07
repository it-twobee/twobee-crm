/** Le pagine di un PDF come pezzi di testo con posizione, lette nel browser (pdfjs). Le usano «Carica documenti» e il conto crediti. */
import { pezziDaPagina } from '@/lib/pdf-pezzi'

export async function pagineDelPdf(f: File) {
  const pdfjs = await import('pdfjs-dist/build/pdf.min.mjs')
  // Da `public/`, copiato prima di dev e build (scripts/copia-pdfjs.mjs), come in PdfViewer.
  pdfjs.GlobalWorkerOptions.workerSrc = `/pdfjs/${pdfjs.version}/pdf.worker.min.mjs`
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await f.arrayBuffer()), isEvalSupported: false }).promise
  try {
    const out = []
    for (let i = 1; i <= Math.min(doc.numPages, 60); i++) out.push(await pezziDaPagina(await doc.getPage(i)))
    return out
  } finally { void doc.destroy() }
}
