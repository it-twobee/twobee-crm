import { NextResponse } from 'next/server'
import { caricaSocial, chiSocial } from '@/lib/social-ped-server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/* §508 — l'esportazione del proprio perimetro: quello che si vede, e niente di
   più. Niente file e niente chiavi dello storage. */
export async function GET() {
  const chi = await chiSocial()
  if (!chi) return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 })
  const r = await caricaSocial(chi)
  if (!r.ok) return NextResponse.json({ error: r.errore }, { status: 503 })
  const { flusso, ciclo, lavori, clienti, ped, brief, segnali, passaggi, cambi, nomi, oggi, io } = r.dati
  return new NextResponse(JSON.stringify({ esportato: oggi, da: io.nome, flusso, ciclo, lavori, clienti, ped, brief, segnali, passaggi, cambi, persone: nomi }, null, 2), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, no-store',
      'Content-Disposition': `attachment; filename="social-twobee-${oggi}.json"`,
    },
  })
}
