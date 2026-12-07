# TWO BEE Gestionale — Contesto Claude Code

## Dove sta il resto — leggilo prima di toccare il dominio
Qui c'è solo quello che vale sempre. Il dettaglio sta in `docs/`, e **non è
storia: sono le regole**. Prima di scrivere codice in uno di questi domini,
apri il suo file — le regole nascono tutte da un numero sbagliato visto sul
database vero, e riscoprirle costa più che leggerle.

| Se tocchi | Leggi |
|---|---|
| contratti, rate, subappalti, `lib/pl-rows.ts`, `lib/revenue.ts`, `lib/subcontracts.ts`, margine digital | `docs/economics-contratti.md` |
| prospetto, `lib/pl-aggregate.ts`, allocazioni (`lib/allocations.ts`), F24, intake movimenti, `lib/cash-plan.ts`, report board | `docs/economics-prospetto.md` |
| piano compensi (`lib/pl.ts`), `lib/cash-calendar.ts`, `lib/payout-window.ts`, `PlClient` | `docs/economics-compensi.md` |
| tenuta di cassa (`lib/cash-runway.ts`), certificazione spunte, ponte conto→saldo, «Prepara il mese» | `docs/economics-cassa.md` |
| IVA (`lib/vat.ts`), Fiscale (`lib/tax.ts`), fatturazione, `lib/money.ts`, provenienza dei numeri | `docs/economics-fiscale.md` |
| `/economics/personale`, `lib/payroll*.ts`, `lib/incentives.ts`, cedolini e F24 | `docs/personale.md` |
| `/economics/banca`, import estratti conto, riconciliazione, sottoconti soci | `docs/banca.md` |
| `lib/risk.ts`, badge rischio in lista/scheda/dashboard | `docs/clienti-rischio.md` |
| migration, `supabase/**`, «questa colonna esiste?» | `docs/migrations.md` |
| `activity_log`, ripristino, versioni, attribuzione | `docs/cronologia.md` |
| workspace, workload, ferie, sezione Task (`lib/task-board.ts`), ricorrenti (`lib/recurrence*.ts`), widget dashboard, progetti/workstream/milestone | `docs/operativita.md` |
| `lib/tracking/**`, tab Tracking/Report/Chiavi/Accessi, QA giornaliero | `docs/tracking.md` |
| `lib/ai/**`, assistente Ctrl+J, tool e azioni rischiose, connettore di Claude (`lib/mcp/**`, `/api/mcp`, `/oauth/consent`) | `docs/ai-assistant.md` |
| copia di test, ramo `test`, `lib/ambiente.ts` | `docs/ambiente-test.md` |
| il rassettaggio chiesto il 1° dicembre 2026 | `docs/rassettaggio-2026-12.md` |
| «a che punto siamo», cosa è applicato, cosa è aperto | `docs/stato.md` |
| commerciale, opportunità, lead commerciali, esiti, passaggio alla delivery | `docs/commerciale.md` |
| portale cliente, inviti, accessi azienda/progetto e recupero password | `docs/portale-cliente.md` |
| file interni, cartelle, upload/download e link pubblici (`lib/storage/**`, `/api/files/**`), area file dei clienti e sezione Documenti | `docs/storage-access.md` |
| utilizzo del tool, presenza, `lib/presenza.ts`, `os_sessions`, `/impostazioni/utilizzo` | `docs/presenza.md` |
| `/social`, PED mensile, `lib/social-ped*.ts`, assegnazioni SMM, brief, archivio social (`lib/social.ts`) | `docs/social.md` |
| sfida LinkedIn del team, `/linkedin`, `lib/linkedin.ts`, l'estensione in `public/estensione-linkedin/` | `docs/sfida-linkedin.md` |
| lavagna del team, `/lavagna`, `lib/lavagna*.ts`, sticker e galleria, anonimato | `docs/lavagna.md` |
| Laboratorio `/economics`, `lib/lab-guard.ts`, `lib/mese-banca.ts`, `lib/invoices-load.ts` | `docs/lab.md` |

## Invarianti — valgono anche senza aprire i doc
- **Nessun valore economico si digita**: contratti e rate sono l'unica scrittura,
  tutto il resto legge e dichiara la provenienza (`lib/economics-source.ts`).
  Niente inline edit di MRR, date contratto o stato pagamenti fuori da Economics.
- **Ogni server action economica chiama `requireEconomicsAdmin()`**
  (`lib/economics-guard.ts`): un file `'use server'` esporta endpoint, nascondere
  un riquadro non è una barriera.
- **Scrivi su una tabella con cronologia? `createActorClient(userId)`**, non
  `createAdminClient()`, o la modifica risulta «Sistema».
- **Il motore delle righe è `lib/pl-rows.ts`**: non ricostruire `RevenueLine` /
  `CostLine` a mano, nemmeno in uno script di verifica.
- **Una regola scritta due volte non è una regola**: se un controllo vive in
  un percorso e non nell'altro, spostalo dentro l'azione che passano tutti.
- **Si può saltare il controllo di ruolo, o il client di servizio, non tutti e
  due** (§329). Un file `'use server'` esporta endpoint: «c'è una sessione» non
  è un permesso. Chi lavora sulla roba di chi chiama può affidarsi alla RLS —
  ma allora deve *passarci*, non usare `createAdminClient()`. Gate:
  `npx tsx lib/actions-guard.check.ts`.
- **Un account del portale cliente non assegna il nostro lavoro** (§409).
  `isPortalAccount()` in `lib/permissions.ts` è l'unica fonte, e il filtro sta
  **nella query** (`.in('role', INTERNAL_COARSE_ROLES)`), non nelle pagine: così
  i profili del portale non arrivano nemmeno al browser. `CLIENT_ROLES` da solo
  non basta — è solo `client`, e un invito al portale crea un **guest**. Se
  serve qualcosa dal cliente si usa la **task al cliente**, che sceglie fra i
  referenti di quell'azienda.
- **Senza login non si tocca niente** (§492, migration 277–278). Il ruolo
  `anon` — chiunque abbia la chiave pubblica, che sta nel JavaScript di ogni
  browser — non ha permessi su tabelle, viste, sequenze e funzioni di
  `public`, e quelle nuove nascono chiuse. Una pagina pubblica che legge dati
  passa dal service role in una route (`/api/invite/*`, `/api/public/*`); una
  RPC davvero pubblica si apre con un `GRANT` scritto e motivato. Una funzione
  `SECURITY DEFINER` chiamabile da `authenticated` deve controllare **chi**
  chiama: fra gli autenticati ci sono anche i clienti del portale.
- **Il ruolo non arriva mai dal client.** `profiles.role` è ciò che
  `get_my_role()` legge per la RLS: non si scrive da un corpo JSON né dai
  metadati di un invito — il trigger `handle_new_user` li ricopia. `app_role`
  dell'elenco chiuso, `role` derivato da `coarseRole()`.
- **TwoBee è una società di consulenza digitale, non un'agenzia** (§359). La
  parola è bandita ovunque si parli di noi — interfaccia, prompt dell'assistente,
  report, documentazione. Resta legittima sugli **altri**: un fornitore, l'agenzia
  di supporto di un cliente, l'Agenzia delle Entrate. Gate:
  `npx tsx lib/parole.check.ts`, con l'elenco delle eccezioni e il motivo di
  ognuna.
- **Un numero plausibile e sbagliato è la sola categoria di errore che nessuno
  va a controllare.** Quando una fonte manca, dichiaralo («n/d», «stimato»,
  «senza contratto»): mai uno zero.
- **Gate del repo**: `npx tsc --noEmit` (ESLint non configurato) + gli
  **centosettantanove** `lib/**/*.check.ts` — anche in sottocartella (`lib/ai/**`,
  `lib/tracking/**`) — con `npx tsx lib/<percorso>.check.ts`: devono dire «Tutti
  i controlli passano».
- **Il numero del paragrafo si prende alla fine** (§406). I `§NNN` sono etichette
  condivise — «vedi §329» deve portare a una cosa sola — e su `main` spingono
  **tre sessioni in parallelo**. Chi sceglie il numero a inizio lavorazione lo
  sceglie senza vedere quello che gli altri stanno per spingere, e se ne accorge
  al push: in una sola giornata è successo sei volte. Quindi si scrive il
  codice, si lancia `npm run paragrafo` un attimo prima del commit, e si
  rinumera solo lì. `npm run paragrafo 406` risponde se quel numero è ancora
  libero ed esce 1 se non lo è, così si può mettere in uno script. Riusare un
  `§NNN` per **correggere la stessa cosa** è giusto e va fatto: la collisione è
  due lavori diversi con lo stesso numero.
- **Anche il numero della migration si prende alla fine** (§423). Il 23
  settembre ci sono state due 254 e una bozza locale 255 che si è scontrata con
  la 255 arrivata su `main`. Una migration in lavorazione **non ha numero**:
  si chiama `supabase/migrations/XXX_nome.sql`, con `-- XXX —` in testa. Un
  attimo prima del commit, `npm run migrazione XXX_nome.sql` le dà il prossimo
  numero libero guardando anche `origin/main` (fa il fetch da sé). Poi si
  aggiorna «La prossima libera è la **NNN**» in `docs/migrations.md` e si
  committa subito. `npm run migrazione 260` esce 1 se quel numero è già preso.
  Gate: `npx tsx lib/migrazioni.check.ts` ferma i numeri doppi, le
  intestazioni rimaste al numero vecchio e il registro che non torna.
- **Prima di applicare una migration, guarda la produzione, non il repo.** Il
  registro può essere indietro, perché anche gli altri applicano (MCP o SQL
  Editor), a volte una successiva prima di una precedente. Fai il fetch e
  confronta le funzioni che la migration riscrive con `pg_get_functiondef`:
  la 254 applicata dopo la 256 le avrebbe riportato indietro la guardia, e
  si sarebbe tornati a non poter eliminare un account. Dopo aver applicato,
  segna nel registro che cosa è andato davvero in produzione.
- **Non lanciare `npm run build` mentre `npm run dev` gira**: condividono `.next`
  e la pagina si apre senza stili. Se succede: ferma il dev, `rm -rf .next`, riavvia.

## Stack & architettura
- **Next.js 14** App Router, TypeScript strict, Tailwind CSS
- **Supabase** PostgreSQL + Auth + RLS (`@/lib/supabase/server` server-side, `@/lib/supabase/client` client-side, `@/lib/supabase/admin` service role)
- **UI**: design token light/dark (vedi «Design system» sotto); Radix UI; lucide-react; sonner toast
- **AI**: due provider. Customer care → Anthropic `claude-haiku-4-5` (`app/actions/cc-ai.ts`,
  chiave `ANTHROPIC_API_KEY`, **non impostata**: quella funzione è spenta e ritorna vuoto).
  Tutto il resto → Groq via fetch, chiave `GROQ_API_KEY`.
  **Il modello Groq non si scrive nel codice**: sta in `lib/ai/model.ts` (env `GROQ_MODEL`,
  default **`qwen/qwen3.6-27b`**). `llama-3.3-70b-versatile` è **dismesso** e risponde 404 —
  era copiato in cinque route e sono morte tutte insieme senza che niente lo segnalasse.
  Il cambio da `openai/gpt-oss-120b` a Qwen è stato fatto **misurando** sullo stesso carico:
  Qwen emette più tool call nello stesso turno (tre, su una domanda composta) dove gpt-oss
  ne fa una sola, **non è un modello di reasoning** (quindi un `max_tokens` stretto accorcia
  la risposta invece di **svuotarla**), e sull'azione che modifica i dati chiama lo strumento
  invece di chiedere conferma a parole. **Ma è durato tre domande**: su questo account
  `qwen/qwen3.8-27b` ha **8.000 token al minuto** e un turno dell'assistente ne consuma da
  3.700 a 9.900 — un turno bruciava il minuto e il secondo prendeva 429. Tutti gli altri
  modelli, `qwen/qwen3.6-27b` compreso, ne hanno **250.000**. Il 3.6 passa le stesse prove
  ed è il default; è un reasoning model, quindi i tetti larghi servono. **Prima di scegliere
  un modello, leggi `x-ratelimit-limit-tokens` sulla risposta**: la qualità si vede in
  quattro domande, il limite si vede in produzione.
- **Charts**: Recharts (client), SVG inline (server/report)
- **Dashboard grid**: react-grid-layout/legacy — layout in localStorage (`twobee-dash-layout-v3`)

## Comandi
```bash
npm run dev        # :3000
npm run build      # mai mentre gira il dev: condividono .next
npm run paragrafo  # qual è il prossimo §NNN libero (vedi sotto)
npm run migrazione # qual è la prossima migration libera, o numera una bozza XXX_
```
`npm run lint` è nel `package.json` ma **non è un gate**: `eslint-config-next` è
installato e il file di configurazione non c'è, quindi `next lint` apre la
procedura interattiva invece di controllare qualcosa. I gate veri sono
`npx tsc --noEmit` e i `lib/**/*.check.ts`.

## Struttura cartelle
```
app/(dashboard)/
  dashboard/page.tsx              ← query parallele + DashboardGrid
  clienti/[id]/page.tsx           ← tabs: Panoramica|KPI|Fatturazione|Documenti|Anagrafica|Relazione
  progetti/page.tsx               ← ProgettiClient: calendario milestone per cliente + elenco
  chat/page.tsx                   ← redirect a /customer-care (la chat non c'è più)
app/actions/                      ← 45 file `'use server'`: ognuno è un endpoint (vedi §329)
  clients.ts                      ← createClientRecord/requireClientCreator, contatti, segmento
  delete-client.ts                ← elimina client + cascade chat/tasks/projects
components/dashboard/             ← tutti i widget (vedi sezione stato)
components/clients/tabs/          ← PanoramicaTab, KpiTab, AnagraficaTab, ProjectStatusTab…
components/projects/ProgettiClient.tsx     ← elenco progetti + ProjectWizard
components/projects/ProjectGantt.tsx       ← il calendario milestone, usato da tre pagine
lib/types/database.ts             ← tutti i tipi
app/api/ai/                       ← assistant, dashboard-chat, kpi-precompile, customer-care-suggest
supabase/migrations/              ← stato reale e prerequisiti in docs/migrations.md
```

## Design system — MAI colori hardcoded
L'app ha tema chiaro e scuro (`[data-theme="light"]` su `<html>`). Ogni colore
passa dai token in `app/globals.css` + `tailwind.config.ts`. Un `#hex`,
un `text-white`, un `bg-red-500` non reagiscono al tema e rompono il contrasto.

**Vietato**: `bg-[#1A1A1A]`, `text-white/40`, `text-red-400`, `text-black`,
`style={{ color: '#F5C800' }}`, `text-[10px]`.

| Serve | Usa |
|---|---|
| sfondo pagina / superficie / hover | `bg-background` `bg-surface` `bg-surface-hover` `bg-surface-active` |
| bordi | `border-border` `border-border-strong` · input/select: `border-border-interactive` |
| testo | `text-text-primary` `text-text-secondary` `text-text-tertiary` |
| **gold come riempimento** (bottone) | `bg-gold` + `text-on-gold` |
| **gold come inchiostro** (testo, icona) | `text-gold-text` |
| stati | `text-success` `text-error` `text-warning` `text-info` `text-accent` `text-orange` (+ `-dim` per i chip) |
| overlay modale | `bg-scrim` |

**I due gold non sono intercambiabili.** `--color-gold` resta vivo in entrambi i
temi perché serve da fondo (nero sopra = 12.4:1). Come testo su bianco farebbe
1.74:1, quindi `--color-gold-text` scurisce in light. Se scrivi `text-gold` il
tema chiaro diventa illeggibile.

- Tipografia: mai sotto `text-2xs` (12px). La scala parte da `text-sm` = 15px.
- Style inline: usa `var(--color-*)`. Per l'alfa niente `${c}18` → `color-mix(in srgb, ${c} 9%, transparent)`.
- Eccezioni legittime: `app/api/**` (HTML standalone senza `:root`), `app/global-error.tsx`
  (fuori dal ThemeProvider), colori brand di terzi (Asana `#F06A35`, Google).
- Ogni interattivo deve avere focus visibile (già globale via `:focus-visible`) e
  `aria-label` se ha solo un'icona.

Verifica: apri la pagina, cambia tema, e controlla il contrasto sul DOM renderizzato
(gli screenshot mentono; le transizioni CSS falsano `getComputedStyle` — disabilitale
con `*{transition:none!important}` prima di misurare).

## Navigazione: «indietro» torna dove eri (§195)
`components/shared/BackLink.tsx`. Un link fisso a `/clienti` è giusto una volta su
due: se arrivi sulla scheda di un cliente **dal conto economico**, perché una rata
è sbagliata, la freccia ti riportava all'elenco clienti e per tornare al mese
dovevi ricominciare. Tre sorgenti in ordine: `?from=` nell'indirizzo (lo scrivono i
link che vogliono un ritorno preciso, e sopravvive a un ricarico) · la pagina
precedente registrata da **`NavMemory`**, montato nel layout della dashboard —
salva `path?query`, quindi torna al **mese giusto** · il `fallback` del chiamante.

Non si usa `router.back()`: dopo un `router.refresh()` o un cambio di tab che ha
scritto nella cronologia, «indietro» torna alla stessa pagina e sembra rotto.
L'etichetta viene da `labelOf()`: dice **dove** si torna, non «Indietro».

**Lo scroll è della pagina.** `main` del layout è già il contenitore scorrevole:
una pagina che aggiunge `h-full` + `flex-1 overflow-y-auto` crea uno scroll dentro
lo scroll, blocca intestazione e avvisi a occupare mezzo schermo e lascia scorrere
una striscia. Usa `min-h-full` e, se serve tenere le tab a portata di mano,
`sticky top-0 z-20`. `main` è `relative` (§451): un elemento `absolute` senza antenato posizionato — gli input `sr-only` dei caricamenti — si ancorava al body e, sotto sezioni aperte, allungava il documento; la pagina intera scorreva e sotto restava il grigio.

## Convenzioni codice
- Nessun commento salvo WHY non ovvi
- Cast join Supabase: `as unknown as Type[]`
- `overflow-x-auto` sui wrapper tabella (mai `overflow-hidden`)
- No `<button>` dentro `<button>` — usare `<div onClick>` per wrapper
- Set spread: `Array.from(new Set([...]))` non `[...new Set(...)]`
- Server Action: `'use server'` + `revalidatePath('/path')`

## DB — tabelle chiave
- `clients`: `company_name, client_type (growth|digital|growth_digital), mrr, client_label, risk_score`
- `projects`: `client_id, name, area (marketing|growth|digital), service_type, service_subtype, operating_model, status, manager_id, deleted_at, portal_*`. `project_type`/`project_kind` non esistono più (reset 144/147): il servizio è `service_type` (es. `social_media_management`)
- `client_kpis`: KPI mensili, unique `(client_id, month)`
- `chat_channels`: `type (cliente|interno|task|customer_care|cliente_interno|team|dm), client_id, project_id, team_key`
- `chat_messages`: `channel_id, sender_id, content`
- `tasks`: `task_type (project|ad_hoc|cliente), project_id, workstream_id, milestone_id, title, status, due_date, assignee_id (PRIMARIO)` — le milestone sono una tabella (`milestones`), non un flag
- `task_assignees`: multi-assegnatario `(task_id, profile_id, is_primary_owner, role)`. **Sorgente canonica** dei 0..N assegnatari; `tasks.assignee_id` resta il primario (= primo della lista) perché molte viste lo leggono. Scrivi SEMPRE via `setTaskAssignees`/`bulkSetTaskAssignees` (service role), che tengono i due in sync.
- `objectives`: OKR aziendali con `progress, status`
- `deals`: pipeline commerciale con `stage`

## Autenticazione e ruoli
- `isSuperAdmin()` → `SUPER_ADMIN_EMAILS = ['m.lucci@twobee.it']` OR `app_role === 'super_admin'`
- `marco.d.lucci@gmail.com` = account sviluppo, NON è super admin
- RLS: `get_my_role()` legge `role` da `profiles` (non `app_role`) — admin, team, client, guest
- **`coarseRole(app_role)` in `lib/permissions.ts` è l'unica fonte per `app_role → role`.** Usala in registrazione (invite/accept), cambio ruolo admin e ovunque serva. Non-admin (manager…partner, viewer) → `role='team'` → il middleware li confina a `/workspace`. Non duplicare la mappa.
- INSERT su `chat_channels` richiede `role = 'admin'` → usare sempre `createAdminClient()` server-side

## Pattern ricorrenti
```ts
// Fetch server-side
const { data } = await createClient().from('table').select('*')

// Admin (bypassa RLS)
import { createAdminClient } from '@/lib/supabase/admin'
const { data } = await createAdminClient().from('table').insert({...})

// Groq AI — il modello NON si scrive qui: viene da lib/ai/model.ts
import { GROQ_MODEL } from '@/lib/ai/model'
const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${process.env.GROQ_API_KEY}` },
  body: JSON.stringify({ model: GROQ_MODEL, max_tokens: 1000,
    messages: [{ role: 'system', content: '...' }, { role: 'user', content: '...' }] }),
})
const parsed = JSON.parse((await res.json()).choices?.[0]?.message?.content?.match(/\{[\s\S]*\}/)?.[0] ?? '{}')
```

## Stati del cliente (`client_label`)
`stabile` · `in_bilico` · **`pending`** · **`lead`** · `perso` · `partner`.

`pending` (§176) = lavorazioni sospese temporaneamente. **Non è un perso**: non
fattura — quindi fuori da MRR attivo, generazione del conto economico, alert e
insight — ma il rapporto è vivo e **non conta come churn**. `paused_at` tiene
l'ultima sospensione, così si sa da quanto è fermo: oltre i 60 giorni scatta
l'alert in dashboard, perché un rapporto sospeso che nessuno richiama diventa un
rapporto perso.

**`lead` (§321) = non è ancora un cliente.** Nasce scrivendo un nome che in
anagrafica non c'è — dal composer di una task ad hoc, dove le due risposte sono
«aggiungi in anagrafica» e «segna come lead». Non fattura, quindi vale la regola
della `pending`: fuori da MRR, conto economico, alert, punteggio di rischio. E
**non è un perso**: un perso era un cliente e non lo è più, un lead non lo è
ancora, e contarlo nel churn direbbe che abbiamo perso qualcuno che non avevamo.

L'alternativa era un campo di testo libero sulla task, ed è la ragione per cui
non si è fatta: un nome che non è una riga è un riferimento sospeso — non si
apre, non si raggruppa, non compare nella scheda di nessuno, e il giorno in cui
diventa un cliente vero non c'è niente da collegare.

`lib/clients.ts` è l'unica fonte: `isLost`, `isPaused`, `isLead`,
`countsInStats` (esclude interni + persi + fermi + lead), `countsInDelivery`
(§328: chi ha consegne da presidiare — dentro i lavori interni, fuori i giri),
`pausedDays`. Non riscrivere il filtro inline: ogni `client_label !== 'perso'`
sparso è un posto che dimenticherà il prossimo stato — ed è successo, perché gli stati sono già
sei. Gate: `npx tsx lib/clients.check.ts` (26 controlli, con l'elenco chiuso
delle label: se ne arriva una settima, il test è il posto dove qualcuno deve
decidere se conta).

## Tipo cliente (§178)
`client_type` non si sceglie: lo dicono i progetti. Solo digital → `digital`,
solo growth o marketing → `growth`, misti → `growth_digital`. Il trigger su
`projects` lo riallinea a ogni creazione, spostamento o eliminazione; senza
progetti resta quello scelto alla creazione del cliente (unico momento in cui
la scelta a mano ha senso). In UI è un badge in sola lettura, mai una select.

## Stato pagamenti (§177)
La fattura esce il **1° giorno utile del mese** e vale **15 giorni**. Da lì:
`pagato` (tutto incassato) · `in_attesa` = **da pagare** (scoperto entro il 15,
è la normalità, non accende niente) · `scaduto` = **non pagato** (dal 16, o un
mese passato ancora scoperto). Su più progetti vale la riga più indietro; il
dettaglio di *quale* progetto manca si legge nella lista clienti.

Lo scrive `sync_client_payment_status` leggendo le checkbox `paid` delle righe
di conto economico e delle rate. Il passaggio dal 15 al 16 lo fa il cron
notturno: nessuno deve toccare niente perché un credito diventi scaduto.
Etichette da `paymentLabel()` in `lib/clients.ts`, mai inline.

## Architettura portali
- **Admin** (`/dashboard`, tutto): `super_admin`, `founder`, `admin`.
- **Workspace** (`/workspace/**`): `manager`, `senior`, `junior`, `stage`, `freelance`, `partner`. I manager possono anche consultare l'anteprima cliente.
- **Cliente** (`/portale/**`): `client`, `guest` non-risorsa.
- **Vendite** (`/vendite/**`, §505): `commerciale` (solo qui), admin e chi del team ha `can_view_deals`.
- **Solo Social** (`/smm`, §509): `smm`, e nient'altro.
- **Risorsa esterna** (`/risorsa/**`): `guest` con `resource_profiles.can_access_resource_portal`.

Il gate è in `middleware.ts` **e** nei layout: nascondere una voce di menu non è
una barriera. I gruppi di ruolo stanno in `lib/permissions.ts`
(`ADMIN_ROLES` / `WORKSPACE_ROLES`), unica fonte di verità: non riscriverli inline.

**Fra tool amministrativo e workspace si muovono gli amministrativi** (§234).
L'anteprima cliente `/portale?client=<id>` è aperta anche ai **manager**, su
richiesta del committente: `canPreviewClientPortal()` è il gate condiviso tra
middleware, lettore server e navigazione. Il manager vede nel selettore solo
Workspace e Portale cliente, e le aziende di `clients_workspace` (quindi non
quelle nascoste). L'anteprima è in sola lettura e non modifica i ruoli dei
profili. Un link che rimbalza è peggio di un link assente (§211).

**I breadcrumb non attraversano il confine** (§234, `samePortal` in
`BackLink.tsx`). Le due sorgenti del ritorno arrivano da fuori: `?from=`, che
chiunque può scrivere nella barra, e la pagina precedente in sessione. Un admin
che apre il workspace ci arriva con la memoria del portale admin addosso, e la
freccia della scheda cliente lo riportava a `/clienti`, fuori dal portale in cui
stava lavorando; per chi è confinato al workspace il link non porta da nessuna
parte, perché il middleware lo rimbalza. La regola è simmetrica: **si torna
dentro il proprio dominio**, altrimenti vale il `fallback`, che il chiamante
costruisce già sulla `base` giusta. `/impostazioni/profilo` è l'unica eccezione,
ed è una porta che esiste davvero. `NavMemory` adesso è montato in **tutti e
due** i layout: nel workspace non c'era, e ogni «indietro» cadeva sul fallback.

**Il dominio economico è chiuso in un posto solo** (§234, `lib/economics-guard.ts`
+ `canSeeEconomics`). Nascondere una voce di menu non è una barriera, e nemmeno
nascondere un riquadro: un file `'use server'` **esporta endpoint**, e chi ha il
codice davanti — cioè chiunque abbia accesso al repository — ne conosce i nomi.
L'unica difesa che regge è il controllo dentro l'azione.

- `requireEconomicsAdmin()` è **uno**, e ci passano `pl`, `revenue`, `costs`,
  `payroll`, `bank`, `tax`, `invoices`. Prima erano sette copie della stessa
  funzione: sette posti dove dimenticarla, e infatti `ownVat` non ce l'aveva.
- Guarda `app_role`, non `role`: `role='admin'` è la mappatura grossolana per la
  RLS e ci cade dentro chiunque sia stato promosso admin di ruolo. Il dominio
  economico è l'ultimo posto dove essere generosi.
- Tre strati, e ognuno risponde a una domanda diversa: il **middleware** instrada
  per portale (col ruolo in memoria per mezzo minuto), il layout `(dashboard)`
  rimanda al workspace chi è workspace, il layout **`economics/`** rilegge dal
  database e chiede `canSeeEconomics`. «Non è workspace» non vuol dire «può
  vedere i numeri». Chi non passa torna alla dashboard, non a una pagina
  d'errore — che confermerebbe l'esistenza della sezione.
- Nel workspace i numeri non partono nemmeno: `clients_workspace` li azzera in
  tabella (100/197/213), `hideEconomics` spegne MRR, pagamenti e anagrafica
  fiscale, e la scheda Economics non viene montata (§211).

Il gate del gruppo `(dashboard)` non era un gate: il layout leggeva il profilo e
non guardava il ruolo, quindi l'unica barriera era il middleware. Ora rilegge il
ruolo dal database a ogni caricamento e rimanda a `/workspace` chi è workspace —
il percorso gli arriva in `x-pathname`, scritto dal middleware, perché
`/impostazioni/profilo` deve restare aperta: è l'unica pagina di quel gruppo che
la sidebar del workspace linka.

**Nascondere un cliente al workspace** (§213, `clients.workspace_hidden`).
GAV Sistemi non è un cliente: è un giro di fatture fra società collegate, e nel
portale operativo compariva in elenco, nella ricerca, nel selettore delle task ad
hoc e nel customer care. Il flag è **separato da `is_internal`** perché sono due
domande diverse: `is_internal` dice «non conta nelle statistiche» e riguarda i
**numeri**, `workspace_hidden` dice «il team non lo vede» e riguarda le
**persone** — un cliente interno può avere lavorazioni vere, e un cliente vero
può essere riservato senza uscire dai conti. Il filtro sta **nella VIEW**, non
nelle pagine: `clients_workspace` è già l'unica porta (§211), quindi vale per
tutte insieme e non si può dimenticare in una pagina nuova. Non nasconde il
**lavoro**: progetti e task assegnate restano visibili a chi le ha in carico, e
la UI lo dichiara — far sparire un'attività dalla lista di qualcuno senza dirglielo
è il modo peggiore di far perdere una consegna. Si tocca dall'anagrafica (admin),
e in lista un badge dice chi è fuori.

**Il cliente nuovo lo apre anche il manager** (§317, `canCreateClients` in
`lib/permissions.ts`). Era admin-only, ma il cliente lo porta chi lo ha in mano:
i manager lo incontrano prima che esista un contratto, e far aprire l'anagrafica
a un altro rimandava referenti e canali a quando qualcuno passava dal portale
admin. Il bottone «Nuovo Cliente» in `ClientiList` non passa più da
`hideEconomics` — quello è il gate delle economics, non dei permessi — ma dal
ruolo, e la porta vera è `requireClientCreator()` nell'action: `admin` + `manager`.

**Creare non è gestire.** Modifica dell'anagrafica, label, canone, dati fiscali
ed eliminazione restano `requireAdmin`. Una sola eccezione (§504,
`puoCambiareStato` in `lib/clients.ts`): il manager riporta attivo un cliente
in pending (`stabile` o `in_bilico`) dal badge in testata, perché quando il
lavoro riparte lo sa chi segue il cliente; il verso si controlla in `applyLabelChange` sullo
stato letto dal database, e fermare, perdere o promuovere resta all'admin. Il workspace resta senza numeri perché
la `NewClientModal` non ne chiede: `mrr: 0`, `payment_status: 'in_attesa'`,
avvio a oggi (§169, li riscrive il primo contratto venduto). La riga che torna
dall'insert arriva però dalla tabella piena, non dalla VIEW: `onCreated` la
azzera prima di metterla in lista, come fa il server (§211).

**La propria roba si tocca sempre** (§322, `docs/operativita.md`). Un permesso
di governo — admin o manager del progetto — non è un permesso di modifica: chi
ha la milestone in carico o la task assegnata ne cambia data, stato e
assegnatario anche senza governare il workstream, mentre titoli, creazione ed
eliminazione restano a chi governa. Due gate distinti (`canEdit`/`canEditTask`
contro `canManage`/`canDelete`), perché la stessa task si modificava da «Le mie
attività» e non dalla pagina del progetto: la stessa domanda non può avere due
risposte a seconda della pagina da cui ci si arriva.

**Tre aree in lista clienti** (§326, `segmentOf` in `lib/clients.ts`,
`clients.internal_kind`). `is_internal` diceva «non conta nelle statistiche» e
sotto quella parola stavano due cose diverse: **GAV Sistemi** ha partita IVA e
fatture — è un giro fra società collegate, e quei documenti stanno nel registro
IVA — mentre **Twobee, Metroquadro, Visionark, Costruisci e arreda** non hanno
né l'una né le altre: sono marchi e lavori nostri. In una lista sola si faceva
il danno due volte, opposto: al primo si chiedeva «da quotare» e non c'è niente
da quotare, al secondo lo stato dei pagamenti e non c'è nessun pagamento.
`needsQuote` risponde a «chi può firmare qualcosa»: non i giri, non gli interni,
non i persi — ma sì i lead (è il loro motivo, §321) e sì i fermi. Un interno
senza `internal_kind` è un **giro**: far comparire una riga di troppo si vede,
farne sparire una no.

**L'area si sposta, e muove due colonne insieme** (§326, `setClientSegment` in
`app/actions/clients.ts`). `is_internal` era modificabile da solo — dal form
anagrafica e dalla creazione — e lasciava `internal_kind` vuoto: Elettra Group è
stata segnata interna dopo il backfill della 220 ed è finita fra le società
collegate senza che nessuno l'avesse deciso. Il default prudente non era
sbagliato; era sbagliato che ci fosse un modo di scrivere una sola delle due.
Adesso `is_internal` **non è più in `EDITABLE`** e nella scheda l'area è in sola
lettura: si sposta dalla lista (barra della selezione, anche su più anagrafiche)
o si sceglie alla creazione. `workspace_hidden` resta una decisione a parte
(§213): l'area riguarda i numeri, il nascondere riguarda le persone.

**«Interni» non vuol dire «nostri»** (§327). Nell'area ci vanno anche **aziende
clienti vere** con cui il rapporto non passa da una fattura: scambio merce,
permute, accordi di altra natura. Quello che le accomuna non è la proprietà — è
che il valore non passa da un documento, e per questo non hanno stato di
fatturazione né un canone da quotare. L'area si cambia da tre punti (barra della
selezione, scheda cliente, creazione) e tutti passano da `setClientSegment`.

**Quale commit gira** (§327, `/api/version`): lo SHA è catturato a **build
time** in `next.config.mjs` — nel container non c'è nessun `.git` da
interrogare — e l'endpoint è pubblico, perché la domanda «l'ultimo push è
arrivato?» si fa prima di aver fatto login.

Dal container lo SHA può **solo** arrivare dal build: `.dockerignore` esclude
`.git`, quindi il `Dockerfile` dichiara `ARG COOLIFY_GIT_COMMIT` e
`ARG SOURCE_COMMIT` (§407). Coolify lo SHA lo conosce come `SOURCE_COMMIT`, ma
**per default lo tiene fuori dal build** (per la cache): va acceso
**Configuration → Advanced → Include Source Commit in Build**
(`include_source_commit_in_build`, acceso il 6 ottobre 2026). Una Build
Variable non serve. Senza, `/api/version` risponde `sha: ""` e tocca dedurre
quale commit gira incrociando `builtAt` con la finestra del deploy — cosa che
con tre sessioni che spingono su `main` si finisce a fare ogni volta.

**Nel portale operativo le tre aree non esistono**: là sono tutti clienti allo
stesso livello, ed è giusto — chi lavora una commessa non ha bisogno di sapere
come si chiama nei conti. L'unica differenza che resta è `workspace_hidden`, che
tiene GAV Sistemi fuori dalle lavorazioni (§213), e passa dalla VIEW
`clients_workspace`, non dalle pagine.

**La colonna Pagamenti è un numero, non una parola** (§326,
`lib/client-billing.ts`). È lo **scaduto cumulativo** delle fatture del cliente,
dalla stessa porta di Fatturazione (`isOpen`): 13.176 € al 9 settembre, gli
stessi che dice la sezione Fatture. Prima leggeva `clients.payment_status` — una
parola scritta dal cron — e sotto lo scoperto **del solo mese in corso**, quindi
un credito di luglio non compariva da nessuna parte. Accanto, dov'era «Settore»,
c'è il **ciclo**: `pagato` · `da emettere fattura` (competenza senza documento
sotto: è un ritardo **nostro**) · `non pagato`. L'ordine conta — prima il non
pagato, che sono soldi già dovuti.

## Chat — non c'è più, il Customer Care sì
`/chat` fa `redirect('/customer-care')` e `SlackChat` non esiste: la chat interna
è stata smontata. Quello che resta vivo sono i canali `customer_care`/`cliente`,
che usa `/customer-care`, e le tabelle `chat_channels`/`chat_messages`, che li
tengono. Se ti serve la storia dei quattro gruppi (team, progetti, DM,
best-ideas) sta nel registro: qui non descriviamo codice che non c'è, perché una
riga di manuale su un componente cancellato manda a cercarlo.

I **messaggi diretti** (`type='dm'`, partecipanti in `chat_dm_participants`)
restano leggibili **solo** dai due, nemmeno dall'admin: la regola vale ancora,
è nella RLS, ed è la ragione per cui la tabella non si legge col service role.

## Calendario e Google
I token stanno in `google_credentials` (RLS deny-all, solo service role).
**Mai** in `user_metadata`: il client dell'utente lo legge e lo riscrive.
`/api/google/events?profileIds=a,b` legge le agende dei colleghi (§446): lo
**staff interno** (`vedeTitoliColleghi`: admin, manager, senior, junior, stage)
legge il **titolo** degli eventi altrui; descrizione, luogo, link e partecipanti
restano del proprietario. Un evento **privato** (Google `visibility: private`,
casella «Privato» nel modulo) è `"Occupato"` per tutti, e freelance, partner,
risorse e portale vedono solo `"Occupato"`. Ferie e permessi approvati sono
impegni visibili al team (ferie 9–18, permessi nelle loro ore; la malattia si
scrive «Assenza»). Le task e le milestone del calendario sono solo di chi guarda.
L'orario di lavoro per conflitti e primo libero è **9–18** ovunque (`ORARIO`).

## Regole di risposta
- Zero preamboli. Vai dritto a codice.
- Spiega solo se non ovvio o richiesto.
- Una sola soluzione proposta salvo richiesta esplicita.
- Modifica solo le righe necessarie.
- Niente riassunti: una riga di conferma basta.
- Leggi solo le righe rilevanti del file.
- TypeScript: zero errori al primo tentativo.
- Non chiedere conferma per modifiche non distruttive.
