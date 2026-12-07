import { ArrowRight, Check, Megaphone, MonitorSmartphone, Rocket, Quote, X } from 'lucide-react'
import { Logo } from '@/components/shared/Logo'
import { AREE, GLOSSARIO, IMBUTO, PERCORSO_CLIENTE, PITCH, SETTORI, type Area } from '@/lib/vendite-contenuti'

const ICONA: Record<Area['id'], typeof Rocket> = { growth: Rocket, marketing: Megaphone, digital: MonitorSmartphone }
const TONO: Record<Area['id'], { fondo: string; testo: string; bordo: string; punto: string }> = {
  growth: { fondo: 'bg-gold-dim', testo: 'text-gold-text', bordo: 'border-border-strong', punto: 'bg-gold' },
  marketing: { fondo: 'bg-accent-dim', testo: 'text-accent', bordo: 'border-border-strong', punto: 'bg-accent' },
  digital: { fondo: 'bg-info-dim', testo: 'text-info', bordo: 'border-border-strong', punto: 'bg-info' },
}

const sezione = 'scroll-mt-16 rounded-2xl border border-border bg-surface p-4 sm:p-6'
const INDICE = [['cosa', 'Cosa siamo'], ['chi', 'A chi ci rivolgiamo'], ['fare', 'Cosa facciamo'], ['imbuto', 'Il percorso del cliente'], ['come', 'Come lavoriamo'], ['parole', 'Le parole del mestiere']] as const

function Titolo({ n, titolo, sotto }: { n: string; titolo: string; sotto: string }) {
  return (
    <div className="mb-4 flex items-start gap-3">
      <span aria-hidden className="mt-0.5 inline-flex h-7 min-w-7 items-center justify-center rounded-lg bg-gold-dim px-1.5 text-xs font-bold text-gold-text tabular">{n}</span>
      <div><h2 className="text-base sm:text-lg font-semibold text-text-primary font-heading">{titolo}</h2><p className="text-sm text-text-secondary">{sotto}</p></div>
    </div>
  )
}

/** Esagono: il motivo della copertina e dei settori, disegnato con i colori del tema. */
function Favi({ className = '' }: { className?: string }) {
  const esagono = (cx: number, cy: number, r: number) => Array.from({ length: 6 }, (_, i) => { const a = Math.PI / 3 * i + Math.PI / 6; return `${cx + r * Math.cos(a)},${cy + r * Math.sin(a)}` }).join(' ')
  const celle: [number, number, number][] = [[60, 60, 0.9], [120, 60, 0.5], [90, 112, 0.7], [30, 112, 0.35], [150, 112, 0.2], [60, 164, 0.45], [120, 164, 0.85]]
  return (
    <svg viewBox="0 0 180 220" className={className} role="img" aria-label="Motivo a nido d’ape">
      {celle.map(([x, y, o], i) => <polygon key={i} points={esagono(x, y, 30)} fill="var(--color-gold)" fillOpacity={o * 0.55} stroke="var(--color-gold)" strokeOpacity={0.9} strokeWidth={1.5} />)}
    </svg>
  )
}

/** L'imbuto: cinque passaggi che si restringono. Le larghezze sono illustrative, non dati. */
function Imbuto() {
  const larghezze = [100, 82, 64, 46, 30]
  return (
    <ol className="space-y-2">
      {IMBUTO.map((p, i) => (
        <li key={p.nome} className="grid items-center gap-3 sm:grid-cols-[minmax(0,22rem)_1fr]">
          <div className="flex justify-center sm:justify-start">
            <div className="flex h-12 items-center justify-center rounded-lg text-sm font-bold text-on-gold" style={{ width: `${larghezze[i]}%`, background: `color-mix(in srgb, var(--color-gold) ${100 - i * 14}%, var(--color-surface))` }}>
              {p.nome}
            </div>
          </div>
          <p className="text-sm text-text-secondary"><span className="text-text-primary">{p.cosa}</span> <span className="text-text-tertiary">Esempio: {p.esempio}</span></p>
        </li>
      ))}
    </ol>
  )
}

export function KnowHow() {
  return (
    <div className="space-y-4 sm:space-y-6">
      {/* ══ copertina ══ */}
      <section className="relative overflow-hidden rounded-3xl border border-border bg-surface p-5 sm:p-10">
        <Favi className="pointer-events-none absolute -right-6 -top-6 hidden h-72 w-auto opacity-70 sm:block" />
        <div className="relative max-w-2xl">
          <Logo variant="mark" className="h-10 w-10" />
          <h1 className="mt-3 text-2xl sm:text-3xl font-semibold text-text-primary font-heading">Il know-how di TwoBee</h1>
          <p className="mt-2 text-base text-text-secondary">Tutto quello che serve per spiegare TwoBee a un cliente, anche se non vieni dal settore e parti da zero. Si legge in dieci minuti, dall’alto in basso.</p>
        </div>
      </section>

      {/* l'indice resta in alto mentre si scorre: sul telefono si salta da una parte all'altra con un tocco */}
      <nav aria-label="Indice" className="sticky top-0 z-10 -mx-3 border-b border-border bg-background px-3 py-2 sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:px-0 sm:py-0">
        <ul className="flex gap-2 overflow-x-auto sm:flex-wrap sm:overflow-visible">
          {INDICE.map(([id, nome]) => (
            <li key={id} className="shrink-0"><a href={`#k-${id}`} className="inline-flex min-h-10 items-center rounded-full border border-border-strong bg-surface px-4 text-sm font-semibold text-text-secondary hover:text-text-primary active:bg-surface-active">{nome}</a></li>
          ))}
        </ul>
      </nav>

      {/* ══ 1. cosa siamo ══ */}
      <section id="k-cosa" className={sezione}>
        <Titolo n="1" titolo="Cosa siamo" sotto="In una frase, e poi cosa ci distingue." />
        <p className="text-base sm:text-lg leading-relaxed text-text-primary">
          TwoBee è una <strong className="text-gold-text">società di consulenza digitale</strong>. Aiutiamo le imprese a fare due cose: <strong>trovare più clienti</strong> e <strong>lavorare meglio</strong> con gli strumenti digitali.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-border-strong bg-success-dim p-4">
            <p className="text-2xs font-semibold uppercase tracking-wider text-success">Siamo</p>
            <ul className="mt-2 space-y-2 text-sm text-text-primary">
              {['Un partner che parte dall’obiettivo del cliente: più richieste, più vendite o meno tempo perso.', 'Chi mette per iscritto cosa si fa, in quanto tempo e quando si paga.', 'Chi guarda i numeri ogni mese insieme al cliente e propone cosa correggere.'].map(t => <li key={t} className="flex gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden />{t}</li>)}
            </ul>
          </div>
          <div className="rounded-xl border border-border bg-background/40 p-4">
            <p className="text-2xs font-semibold uppercase tracking-wider text-text-tertiary">Non siamo</p>
            <ul className="mt-2 space-y-2 text-sm text-text-primary">
              {['Un fornitore che consegna un singolo lavoro e sparisce.', 'Chi vende servizi senza chiedere a cosa servono.', 'Chi promette risultati sicuri: nessuno può farlo onestamente.'].map(t => <li key={t} className="flex gap-2"><X className="mt-0.5 h-4 w-4 shrink-0 text-text-tertiary" aria-hidden />{t}</li>)}
            </ul>
          </div>
        </div>
        <figure className="mt-4 flex gap-3 rounded-xl border border-border-strong bg-gold-dim p-4">
          <Quote className="mt-0.5 h-5 w-5 shrink-0 text-gold-text" aria-hidden />
          <div><figcaption className="text-2xs font-semibold uppercase tracking-wider text-gold-text">Da dire in trenta secondi</figcaption>
            <blockquote className="mt-1 text-sm leading-relaxed text-text-primary">{PITCH.trenta}</blockquote></div>
        </figure>
      </section>

      {/* ══ 2. a chi ci rivolgiamo ══ */}
      <section id="k-chi" className={sezione}>
        <Titolo n="2" titolo="A chi ci rivolgiamo" sotto="Imprese vere, di dimensioni medio-piccole, con un titolare che decide." />
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
          <div className="rounded-xl border border-border bg-background/40 p-4 space-y-3 text-sm text-text-primary">
            <p className="text-2xs font-semibold uppercase tracking-wider text-text-tertiary">Il cliente tipo</p>
            <p>Una piccola o media impresa italiana, spesso con il titolare ancora in prima linea. Ha un buon prodotto o servizio, ma <strong>troppo poco tempo e poche persone</strong> per occuparsi di marketing e strumenti digitali.</p>
            <p className="text-text-secondary">Con chi parli: <strong className="text-text-primary">il titolare o il responsabile commerciale</strong>. Parla di clienti, di preventivi e di tempo, non di tecnologia.</p>
          </div>
          <div>
            <p className="mb-2 text-2xs font-semibold uppercase tracking-wider text-text-tertiary">I settori in cui lavoriamo oggi</p>
            <ul className="grid gap-2 sm:grid-cols-2">
              {SETTORI.map(s => (
                <li key={s.nome} className="flex gap-3 rounded-xl border border-border bg-surface-hover/40 p-3">
                  <svg viewBox="0 0 24 24" className="mt-0.5 h-5 w-5 shrink-0" aria-hidden><polygon points="12,2 21,7 21,17 12,22 3,17 3,7" fill="var(--color-gold-dim)" stroke="var(--color-gold)" strokeWidth="1.5" /></svg>
                  <span><span className="block text-sm font-semibold text-text-primary">{s.nome}</span><span className="block text-2xs text-text-secondary">{s.esempio}</span></span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* ══ 3. cosa facciamo ══ */}
      <section id="k-fare" className={sezione}>
        <Titolo n="3" titolo="Cosa facciamo" sotto="Tre aree. Ognuna risponde a una domanda che il cliente si fa davvero." />
        <ol className="mb-4 flex flex-col items-stretch gap-2 sm:flex-row sm:items-center" aria-label="Le tre aree in sequenza">
          {AREE.map((a, i) => {
            const Icona = ICONA[a.id], t = TONO[a.id]
            return (
              <li key={a.id} className="flex flex-1 items-center gap-2">
                <div className={`flex flex-1 items-center gap-3 rounded-xl border ${t.bordo} ${t.fondo} px-3 py-3`}>
                  <Icona className={`h-6 w-6 shrink-0 ${t.testo}`} aria-hidden />
                  <span><span className={`block text-sm font-bold ${t.testo}`}>{a.nome}</span><span className="block text-2xs text-text-secondary">{a.domanda}</span></span>
                </div>
                {i < AREE.length - 1 && <ArrowRight className="hidden h-4 w-4 shrink-0 text-text-tertiary sm:block" aria-hidden />}
              </li>
            )
          })}
        </ol>
        <div className="grid gap-4 lg:grid-cols-3">
          {AREE.map(a => {
            const Icona = ICONA[a.id], t = TONO[a.id]
            return (
              <article key={a.id} className={`flex flex-col rounded-2xl border ${t.bordo} bg-background/40 p-4`}>
                <div className="flex items-center gap-3">
                  <span className={`inline-flex h-10 w-10 items-center justify-center rounded-xl ${t.fondo}`}><Icona className={`h-5 w-5 ${t.testo}`} aria-hidden /></span>
                  <div><h3 className="text-base font-bold text-text-primary font-heading">{a.nome}</h3><p className="text-2xs text-text-secondary">{a.domanda}</p></div>
                </div>
                <p className="mt-3 text-sm leading-relaxed text-text-primary">{a.spiega}</p>
                <div className="mt-3 rounded-xl bg-surface-hover/60 p-3"><p className="text-2xs font-semibold uppercase tracking-wider text-text-tertiary">Un esempio concreto</p><p className="mt-1 text-sm text-text-primary">{a.esempio}</p></div>
                <p className="mt-3 text-2xs font-semibold uppercase tracking-wider text-text-tertiary">Cosa comprende</p>
                <ul className="mt-1 space-y-1.5 text-sm text-text-primary">{a.servizi.map(s => <li key={s} className="flex gap-2"><span aria-hidden className={`mt-2 h-1.5 w-1.5 shrink-0 rounded-full ${t.punto}`} />{s}</li>)}</ul>
                <dl className="mt-3 space-y-2 border-t border-border pt-3 text-sm">
                  <div><dt className="text-2xs font-semibold uppercase tracking-wider text-text-tertiary">Per chi</dt><dd className="text-text-primary">{a.perChi}</dd></div>
                  <div><dt className="text-2xs font-semibold uppercase tracking-wider text-text-tertiary">Cosa porta</dt><dd className="text-text-primary">{a.porta}</dd></div>
                </dl>
              </article>
            )
          })}
        </div>
      </section>

      {/* ══ imbuto ══ */}
      <section id="k-imbuto" className={sezione}>
        <Titolo n="4" titolo="Dove lavoriamo: il percorso di un cliente" sotto="Da chi non conosce l’impresa a chi compra. A ogni passaggio ne restano meno: il nostro lavoro è farne arrivare di più fino in fondo." />
        <Imbuto />
        <p className="mt-3 text-2xs text-text-tertiary">Le larghezze servono solo a far vedere che il numero scende a ogni passaggio: non sono percentuali reali.</p>
      </section>

      {/* ══ come lavoriamo ══ */}
      <section id="k-come" className={sezione}>
        <Titolo n="5" titolo="Come lavoriamo" sotto="Cinque passi, uguali per ogni cliente. È ciò che il commerciale può raccontare nella prima chiamata." />
        <ol className="grid gap-3 md:grid-cols-5">
          {PERCORSO_CLIENTE.map((p, i) => (
            <li key={p.n} className="relative rounded-xl border border-border bg-background/40 p-4">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-gold text-sm font-bold text-on-gold tabular">{p.n}</span>
              <h3 className="mt-2 text-sm font-bold text-text-primary">{p.titolo}</h3>
              <p className="mt-1 text-sm text-text-secondary">{p.testo}</p>
              {i < PERCORSO_CLIENTE.length - 1 && <ArrowRight aria-hidden className="absolute -right-3 top-1/2 hidden h-4 w-4 -translate-y-1/2 text-text-tertiary md:block" />}
            </li>
          ))}
        </ol>
        <ul className="mt-4 grid gap-2 sm:grid-cols-3">
          {PITCH.differenze.map(d => <li key={d} className="flex gap-2 rounded-xl border border-border bg-surface-hover/40 p-3 text-sm text-text-primary"><Check className="mt-0.5 h-4 w-4 shrink-0 text-gold-text" aria-hidden />{d}</li>)}
        </ul>
      </section>

      {/* ══ glossario ══ */}
      <section id="k-parole" className={sezione}>
        <Titolo n="6" titolo="Le parole del mestiere" sotto="Se un cliente le usa e non le conosci, è qui. Se le usi tu, spiegale con queste frasi." />
        <dl className="grid gap-3 sm:grid-cols-2">
          {GLOSSARIO.map(v => (
            <div key={v.termine} className="rounded-xl border border-border bg-background/40 p-4">
              <dt className="text-sm font-bold text-gold-text">{v.termine}</dt>
              <dd className="mt-1 text-sm text-text-primary">{v.significa}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  )
}
