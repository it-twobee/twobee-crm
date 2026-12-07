'use client'

/**
 * §429 — chi lavora i lead: la concessione `can_view_deals`, che aveva perso la sua
 * schermata con il modulo vecchio. Senza, l'area la vedevano solo gli admin.
 *
 * Il manager abilitato vede tutte le trattative, gli altri ruoli solo quelle
 * assegnate a loro (`salesAccess`): la colonna lo dice, perché «abilitato»
 * senza dire *a cosa* fa credere a un junior di vedere la pipeline intera.
 */

import { Fragment, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, ShieldOff, Trash2, Users } from 'lucide-react'
import { toast } from 'sonner'
import { setSalesAllPermission, setSalesManager, setSalesPermission } from '@/app/actions/sales'
import { setCommercialeAttivo } from '@/app/actions/sales-inviti'
import { adminDeleteUser, adminUserTraces, type Traccia } from '@/app/actions/admin-user'
import { ROLE_LABELS } from '@/lib/permissions'
import type { AppRole } from '@/lib/types/database'

export type PersonaAccesso = { id: string; nome: string; ruolo: AppRole; abilitato: boolean; tutti: boolean; manager?: boolean; attivo?: boolean }

export function AccessoCommercialeClient({ persone, titolo = 'Chi lavora i lead', conAccesso = false }: { persone: PersonaAccesso[]; titolo?: string; conAccesso?: boolean }) {
  const [attivi, setAttivi] = useState(() => Object.fromEntries(persone.map(p => [p.id, p.attivo !== false])))
  const [stato, setStato] = useState(() => Object.fromEntries(persone.map(p => [p.id, p.abilitato])))
  const [tutti, setTutti] = useState(() => Object.fromEntries(persone.map(p => [p.id, p.tutti])))
  const [manager, setManager] = useState(() => Object.fromEntries(persone.map(p => [p.id, !!p.manager])))
  const [inCorso, setInCorso] = useState<string | null>(null)
  const [, startTransition] = useTransition()
  const router = useRouter()
  const [daEliminare, setDaEliminare] = useState<{ id: string; tracce: Traccia[] } | null>(null)

  function togliPermessi(p: PersonaAccesso) {
    setInCorso(p.id)
    startTransition(async () => {
      try {
        if (manager[p.id]) await setSalesManager(p.id, false)
        if (tutti[p.id]) await setSalesAllPermission(p.id, false)
        if (stato[p.id]) await setSalesPermission(p.id, false)
        setManager(s => ({ ...s, [p.id]: false }))
        setTutti(s => ({ ...s, [p.id]: false }))
        setStato(s => ({ ...s, [p.id]: false }))
        toast.success(`Permessi di ${p.nome} tolti`)
      } catch (e) {
        toast.error(e instanceof Error ? e.message : 'Operazione non riuscita')
        router.refresh()
      } finally {
        setInCorso(null)
      }
    })
  }

  // prima si legge cosa si porta via la cancellazione, poi si conferma
  function chiediElimina(p: PersonaAccesso) {
    setInCorso(p.id)
    startTransition(async () => {
      try {
        setDaEliminare({ id: p.id, tracce: await adminUserTraces(p.id) })
      } catch (e) {
        toast.error(e instanceof Error ? e.message : 'Operazione non riuscita')
      } finally {
        setInCorso(null)
      }
    })
  }

  function elimina(p: PersonaAccesso) {
    setInCorso(p.id)
    startTransition(async () => {
      try {
        const esito = await adminDeleteUser(p.id)
        if (!esito.ok) { toast.error(esito.errore); return }
        setDaEliminare(null)
        toast.success(`: account eliminato da TwoBee OS`)
        router.refresh()
      } catch (e) {
        toast.error(e instanceof Error ? e.message : 'Eliminazione non riuscita')
      } finally {
        setInCorso(null)
      }
    })
  }

  function cambia(p: PersonaAccesso) {
    const nuovo = !stato[p.id]
    setInCorso(p.id)
    startTransition(async () => {
      try {
        await setSalesPermission(p.id, nuovo)
        setStato(s => ({ ...s, [p.id]: nuovo }))
        toast.success(nuovo ? `${p.nome} lavora i lead` : `${p.nome} non vede più l'area commerciale`)
      } catch (e) {
        toast.error(e instanceof Error ? e.message : 'Operazione non riuscita')
      } finally {
        setInCorso(null)
      }
    })
  }

  function cambiaAttivo(p: PersonaAccesso) {
    const nuovo = !attivi[p.id]
    setInCorso(p.id)
    startTransition(async () => {
      try {
        await setCommercialeAttivo(p.id, nuovo)
        setAttivi(s => ({ ...s, [p.id]: nuovo }))
        toast.success(nuovo ? `${p.nome} può entrare` : `${p.nome} non può più entrare`)
      } catch (e) {
        toast.error(e instanceof Error ? e.message : 'Operazione non riuscita')
      } finally {
        setInCorso(null)
      }
    })
  }

  function cambiaManager(p: PersonaAccesso) {
    const nuovo = !manager[p.id]
    setInCorso(p.id)
    startTransition(async () => {
      try {
        await setSalesManager(p.id, nuovo)
        setManager(s => ({ ...s, [p.id]: nuovo }))
        toast.success(nuovo ? `${p.nome} è manager vendite` : `${p.nome} non è più manager vendite`)
      } catch (e) {
        toast.error(e instanceof Error ? e.message : 'Operazione non riuscita')
      } finally {
        setInCorso(null)
      }
    })
  }

  function cambiaTutti(p: PersonaAccesso) {
    const nuovo = !tutti[p.id]
    setInCorso(p.id)
    startTransition(async () => {
      try {
        await setSalesAllPermission(p.id, nuovo)
        setTutti(s => ({ ...s, [p.id]: nuovo }))
        toast.success(nuovo ? `${p.nome} vede tutti i lead` : `${p.nome} vede solo i suoi lead`)
      } catch (e) {
        toast.error(e instanceof Error ? e.message : 'Operazione non riuscita')
      } finally {
        setInCorso(null)
      }
    })
  }

  const abilitati = persone.filter(p => stato[p.id]).length

  return (
    <section className="max-w-5xl mx-auto space-y-4">
      <div className="flex items-start gap-3">
        <span className="w-9 h-9 rounded-xl bg-gold-dim flex items-center justify-center shrink-0">
          <Users className="w-4 h-4 text-gold-text" />
        </span>
        <div>
          <h2 className="text-lg font-black text-text-primary font-heading">{titolo}</h2>
          <p className="mt-1 text-xs text-text-secondary">
            Gli admin vedono sempre l&apos;area. Qui si abilita il resto del team: un manager vede tutte
            le trattative, gli altri solo quelle assegnate a loro. Un account «solo Commerciale» può diventare
            <strong> manager vendite</strong>: governa la pipeline e invita altri commerciali, dentro Vendite e basta. {abilitati} su {persone.length} abilitati.
          </p>
        </div>
      </div>

      {persone.length === 0 ? (
        <p className="text-xs text-text-tertiary bg-surface border border-border rounded-2xl px-4 py-3">
          Nessuna persona attiva nel workspace.
        </p>
      ) : (
        <div className="bg-surface border border-border rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className={`w-full text-xs ${conAccesso ? 'min-w-[820px]' : 'min-w-[640px]'}`}>
              <thead>
                <tr className="bg-surface-hover text-2xs font-bold text-text-tertiary uppercase tracking-wider">
                  <th scope="col" className="px-3 py-3 first:pl-5 last:pr-5 text-left">Persona</th>
                  <th scope="col" className="px-3 py-3 first:pl-5 last:pr-5 text-left w-32">Ruolo</th>
                  <th scope="col" className="px-3 py-3 first:pl-5 last:pr-5 text-left w-48">Vede</th>
                  {conAccesso && <th scope="col" className="px-3 py-3 first:pl-5 last:pr-5 text-center w-28">Account attivo</th>}
                  <th scope="col" className="px-3 py-3 first:pl-5 last:pr-5 text-center w-28">Abilitato</th>
                  <th scope="col" className="px-3 py-3 first:pl-5 last:pr-5 text-center w-32">Vede tutti i lead</th>
                  <th scope="col" className="px-3 py-3 first:pl-5 last:pr-5 text-center w-32">Manager vendite</th>
                  {conAccesso && <th scope="col" className="px-3 py-3 first:pl-5 last:pr-5 text-center w-24">Rimuovi</th>}
                </tr>
              </thead>
              <tbody>
                {persone.map(p => {
                  const on = stato[p.id]
                  return (
                    <Fragment key={p.id}>
                    <tr className="border-t border-border">
                      <td className="px-3 py-3 first:pl-5 last:pr-5 text-text-primary font-medium whitespace-nowrap">{p.nome}</td>
                      <td className="px-3 py-3 first:pl-5 last:pr-5 text-text-secondary">{ROLE_LABELS[p.ruolo] ?? p.ruolo}</td>
                      <td className="px-3 py-3 first:pl-5 last:pr-5 text-text-secondary">
                        {manager[p.id] ? 'Tutte le trattative e gli inviti' : !on ? '—' : p.ruolo === 'manager' || tutti[p.id] ? 'Tutte le trattative' : 'Solo le sue'}
                      </td>
                      {conAccesso && (
                        <td className="px-3 py-3 first:pl-5 last:pr-5 text-center">
                          <button role="switch" aria-checked={attivi[p.id]} aria-label={`Account attivo per ${p.nome}`}
                            onClick={() => cambiaAttivo(p)} disabled={inCorso !== null}
                            className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors disabled:opacity-50 ${attivi[p.id] ? 'bg-gold' : 'bg-surface-active border border-border-interactive'}`}>
                            <span className={`inline-block h-3.5 w-3.5 rounded-full transition-transform ${attivi[p.id] ? 'translate-x-[18px] bg-on-gold' : 'translate-x-[3px] bg-text-tertiary'}`} />
                          </button>
                        </td>
                      )}
                      <td className="px-3 py-3 first:pl-5 last:pr-5 text-center">
                        <button role="switch" aria-checked={on} aria-label={`Area commerciale per ${p.nome}`}
                          onClick={() => cambia(p)} disabled={inCorso !== null || attivi[p.id] === false}
                          className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors disabled:opacity-50 ${on ? 'bg-gold' : 'bg-surface-active border border-border-interactive'}`}>
                          {inCorso === p.id
                            ? <Loader2 className="w-3 h-3 mx-auto animate-spin text-text-secondary" />
                            : <span className={`inline-block h-3.5 w-3.5 rounded-full transition-transform ${on ? 'translate-x-[18px] bg-on-gold' : 'translate-x-[3px] bg-text-tertiary'}`} />}
                        </button>
                      </td>
                      <td className="px-3 py-3 first:pl-5 last:pr-5 text-center">
                        {p.ruolo === 'manager' ? <span className="text-text-tertiary">già tutti</span> : (
                          <button role="switch" aria-checked={!!tutti[p.id]} aria-label={`Tutti i lead per ${p.nome}`}
                            onClick={() => cambiaTutti(p)} disabled={inCorso !== null || !on}
                            className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors disabled:opacity-50 ${tutti[p.id] ? 'bg-gold' : 'bg-surface-active border border-border-interactive'}`}>
                            <span className={`inline-block h-3.5 w-3.5 rounded-full transition-transform ${tutti[p.id] ? 'translate-x-[18px] bg-on-gold' : 'translate-x-[3px] bg-text-tertiary'}`} />
                          </button>
                        )}
                      </td>
                      <td className="px-3 py-3 first:pl-5 last:pr-5 text-center">
                        {p.ruolo === 'commerciale' ? (
                          <button role="switch" aria-checked={!!manager[p.id]} aria-label={`Manager vendite: ${p.nome}`}
                            onClick={() => cambiaManager(p)} disabled={inCorso !== null}
                            className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors disabled:opacity-50 ${manager[p.id] ? 'bg-gold' : 'bg-surface-active border border-border-interactive'}`}>
                            <span className={`inline-block h-3.5 w-3.5 rounded-full transition-transform ${manager[p.id] ? 'translate-x-[18px] bg-on-gold' : 'translate-x-[3px] bg-text-tertiary'}`} />
                          </button>
                        ) : <span className="text-text-tertiary">—</span>}
                      </td>
                      {conAccesso && (
                        <td className="px-3 py-3 first:pl-5 last:pr-5 text-center whitespace-nowrap">
                          <button type="button" aria-label={`Togli tutti i permessi a ${p.nome}`} title="Togli tutti i permessi"
                            onClick={() => togliPermessi(p)} disabled={inCorso !== null || attivi[p.id] === false || (!on && !tutti[p.id] && !manager[p.id])}
                            className="p-1.5 rounded-lg text-text-tertiary hover:text-warning hover:bg-surface-hover disabled:opacity-40">
                            <ShieldOff className="w-4 h-4" />
                          </button>
                          <button type="button" aria-label={`Elimina ${p.nome} da TwoBee OS`} title="Elimina la persona"
                            onClick={() => chiediElimina(p)} disabled={inCorso !== null}
                            className="p-1.5 rounded-lg text-text-tertiary hover:text-error hover:bg-surface-hover disabled:opacity-40">
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      )}
                    </tr>
                    {daEliminare?.id === p.id && (
                      <tr className="bg-error-dim">
                        <td colSpan={8} className="px-3 py-3">
                          <p className="font-bold text-text-primary">Eliminare {p.nome} da TwoBee OS? Account e accesso spariscono e non si recuperano.</p>
                          <p className="mt-1 text-text-secondary">
                            {daEliminare.tracce.length
                              ? `Dati collegati: ${daEliminare.tracce.map(t => `${t.tabella} (${t.righe}${t.azione === 'cascade' ? ', si cancellano' : ', bloccano'})`).join(' · ')}`
                              : 'Non risultano dati collegati che si cancellano o bloccano.'}
                          </p>
                          <div className="mt-2 flex gap-2">
                            <button type="button" onClick={() => elimina(p)} disabled={inCorso !== null}
                              className="rounded-lg border border-error px-3 py-1.5 font-bold text-error disabled:opacity-50">
                              {inCorso === p.id ? 'Elimino…' : 'Elimina definitivamente'}
                            </button>
                            <button type="button" onClick={() => setDaEliminare(null)} disabled={inCorso !== null}
                              className="rounded-lg border border-border-interactive px-3 py-1.5 text-text-secondary">Annulla</button>
                          </div>
                        </td>
                      </tr>
                    )}
                    </Fragment>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  )
}
