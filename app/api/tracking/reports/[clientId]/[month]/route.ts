import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { requireStaff } from '@/lib/tracking/guards'
import { getObject } from '@/lib/storage/s3'
import { monthLabel, parseMonth } from '@/lib/tracking/monthly-report'
import { errorMessage, isTrackingError } from '@/lib/tracking/errors'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const MIME = { html: 'text/html; charset=utf-8', pdf: 'application/pdf' } as const

/**
 * Il report del mese così come è stato caricato, per l'iframe del tab Report
 * e per «Apri» / «Scarica» (`?scarica=1`). Sessione staff, come le action.
 *
 * L'HTML viene da fuori (lo genera Claude Code, con script e librerie da
 * CDN): l'intestazione `sandbox` lo fa girare in un'origine opaca, quindi i
 * grafici funzionano ma la pagina non legge né la sessione né le API del CRM,
 * sia dentro la scheda sia aperta da sola. Non si usa l'attributo `sandbox`
 * dell'iframe: alcuni browser incorporati bloccano gli iframe che ce l'hanno.
 */
export async function GET(req: Request, { params }: { params: { clientId: string; month: string } }) {
  try {
    await requireStaff()
    const month = parseMonth(params.month)
    const { data: row } = await createAdminClient().from('tracking_monthly_reports')
      .select('kind, filename, object_key').eq('client_id', params.clientId).eq('month', month).maybeSingle()
    if (!row) return NextResponse.json({ error: `Nessun report per ${monthLabel(month)}` }, { status: 404 })

    let obj
    try {
      obj = await getObject(row.object_key as string)
    } catch (e) {
      return NextResponse.json({ error: 'Archivio file non disponibile: ' + errorMessage(e) }, { status: 502 })
    }

    const kind = row.kind as keyof typeof MIME
    const download = new URL(req.url).searchParams.get('scarica') === '1'
    const headers: Record<string, string> = {
      'Content-Type': MIME[kind],
      'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(row.filename as string)}`,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-store',
    }
    if (obj.contentLength) headers['Content-Length'] = String(obj.contentLength)
    if (kind === 'html') headers['Content-Security-Policy'] = 'sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox'
    return new NextResponse(obj.body, { headers })
  } catch (e) {
    const status = isTrackingError(e) ? e.status : 500
    if (status >= 500) console.error('[tracking] report:', e)
    return NextResponse.json({ error: errorMessage(e) }, { status })
  }
}
