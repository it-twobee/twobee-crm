import { FlaskConical } from 'lucide-react'

/** §517 — il segno delle aree che vede solo il super admin (in prova o riservate) */
export function SoloTu({ className = 'h-3.5 w-3.5' }: { className?: string }) {
  return (
    <span role="img" aria-label="Area visibile solo a te" title="Area visibile solo a te" className="inline-flex shrink-0 text-orange">
      <FlaskConical className={className} aria-hidden />
    </span>
  )
}
