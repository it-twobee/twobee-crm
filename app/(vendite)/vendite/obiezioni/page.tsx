import { ObiezioniClient } from '@/components/vendite/ObiezioniClient'

export const metadata = { title: 'Domande e obiezioni · Vendite' }

export default function ObiezioniPage() {
  return (
    <div className="p-3 sm:p-6 max-w-5xl mx-auto space-y-4 sm:space-y-5">
      <header>
        <h1 className="text-2xl font-semibold text-text-primary font-heading">Domande e obiezioni</h1>
        <p className="mt-1 text-sm text-text-secondary max-w-2xl">I lead ci hanno lasciato il contatto di loro volontà: hanno un’esigenza viva. Qui trovi i loro problemi, le domande per farli emergere e le obiezioni tecniche con cui rispondere. Lo scopo della chiamata è uno solo: fissare l’audit gratuito.</p>
      </header>
      <ObiezioniClient />
    </div>
  )
}
