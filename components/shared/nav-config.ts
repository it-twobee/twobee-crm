import {
  LayoutDashboard, Users, FolderOpen, Settings, CalendarDays, Headphones,
  Ticket, UserCircle2, History, Lightbulb, Briefcase, ListChecks, ListTodo,
  Wallet, Handshake, Radar, Activity, Upload,
  Megaphone, Trophy, Sticker, PhoneCall,
} from 'lucide-react'
import { eTest } from '@/lib/ambiente'

export interface NavItem {
  href: string
  icon: typeof LayoutDashboard
  label: string
  superAdminOnly?: boolean
  adminOnly?: boolean
  /** §517 — in prova: solo il super admin (la pagina si protegge da sé) */
  sperimentale?: boolean
  /** §517 — nella copia di test sostituisce la voce di produzione */
  soloTest?: boolean
  soloProduzione?: boolean
}
export interface NavSection {
  label: string
  items: NavItem[]
}

// Fonte unica della navigazione admin: usata da Sidebar (desktop) e MobileNav.
export const navSections: NavSection[] = [
  {
    label: 'Dashboard',
    items: [
      { href: '/dashboard', icon: LayoutDashboard, label: 'Dashboard' },
      { href: '/le-mie-attivita', icon: ListChecks, label: 'Le mie attività' },
    ],
  },
  {
    label: 'Clienti',
    items: [
      { href: '/clienti', icon: Users, label: 'Clienti' },
      /* §375 — `Handshake` e non `Target`: `Target` era l'unica icona usata
         due volte in tutta la barra, qui e su «Costi e budget». Due sezioni
         diverse con lo stesso simbolo sono due sezioni che si confondono, e
         l'icona è la prima cosa che si cerca quando si sa dove si vuole
         andare ma non come si chiama la voce. */
      { href: '/commerciale', icon: Handshake, label: 'Commerciale', adminOnly: true },
      // §506 — la sezione di chi vende: dashboard e pipeline
      { href: '/vendite', icon: PhoneCall, label: 'Vendite', adminOnly: true },
      { href: '/progetti', icon: Briefcase, label: 'Progetti' },
      // §467 — il calendario dei contenuti di tutti i progetti social
      { href: '/social', icon: Megaphone, label: 'Social' },
      { href: '/ad-hoc', icon: ListTodo, label: 'Task' },
      // §316 — stato tracking e QA giornaliero, per tutti i clienti
      { href: '/tracking', icon: Radar, label: 'Tracking' },
      { href: '/customer-care', icon: Headphones, label: 'Customer Care', sperimentale: true },
      { href: '/customer-care/tickets', icon: Ticket, label: 'Ticket', sperimentale: true },
    ],
  },
  {
    label: 'Lavori',
    items: [
      { href: '/calendario', icon: CalendarDays, label: 'Calendario' },
      { href: '/documenti', icon: FolderOpen, label: 'Documenti' },
    ],
  },
  {
    label: 'Economics',
    // dati economici: la pagina rimbalza chi non è admin, la voce non si mostra
    items: [
      // §517 — Economics è il Laboratorio: il mese con i riepiloghi, e da lì tutte le sezioni
      { href: '/economics', icon: Wallet, label: 'Economics', superAdminOnly: true },
      // §449 — la porta unica: estratti conto e fatture, tutti insieme
      { href: '/economics/carica', icon: Upload, label: 'Carica documenti', adminOnly: true },
    ],
  },
  {
    label: 'Team',
    items: [
      { href: '/hr', icon: UserCircle2, label: 'HR & Team' },
      // §477 — la sfida LinkedIn del mese: impression e reazioni dei post del team
      { href: '/linkedin', icon: Trophy, label: 'Sfida LinkedIn' },
      // la lavagna del team: post-it, sticker, foto e link, anonimi (docs/lavagna.md)
      { href: '/lavagna', icon: Sticker, label: 'Lavagna' },
    ],
  },
  {
    label: 'Sistema',
    items: [
      { href: '/feedback', icon: Lightbulb, label: 'Feedback', adminOnly: true },
      { href: '/impostazioni/cronologia', icon: History, label: 'Cronologia', adminOnly: true },
      /* §410 — chi usa il tool, quanto e da quanto non entra. Solo super admin:
         è l'unica pagina che parla delle persone invece che del lavoro. */
      { href: '/impostazioni/utilizzo', icon: Activity, label: 'Utilizzo', superAdminOnly: true },
      // §522 — Chiavi tracking e Fasi del commerciale stanno in Impostazioni, che è la porta di tutto il resto
      // §517 — per ultima: è la porta di tutto il resto
      { href: '/impostazioni', icon: Settings, label: 'Impostazioni', adminOnly: true },
    ],
  },
]

/** le voci che valgono in questo ambiente (produzione o copia di test) */
export const voceDelAmbiente = (item: NavItem) => !(eTest() ? item.soloProduzione : item.soloTest)
