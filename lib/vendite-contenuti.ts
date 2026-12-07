/**
 * I contenuti di formazione dell'area Vendite: le domande da fare e le obiezioni da gestire, per i due
 * tipi di lead, e il know-how di TwoBee spiegato a chi parte da zero.
 *
 * Sono **testo in codice**, non dati: cambiano di rado e vanno riletti da una persona prima di
 * pubblicarli. Non contengono prezzi, tempi di consegna né risultati promessi: quelli stanno
 * nell'accordo e li dice chi firma. Dove serve un numero la risposta dice come arrivarci, non lo inventa.
 *
 * Gate: `npx tsx lib/vendite-contenuti.check.ts`.
 */

export type TipoLead = 'growth' | 'digital'

export type Obiezione = {
  id: string
  /** la frase, come la dice il cliente */
  frase: string
  /** cosa sta davvero dicendo: quasi mai è quello che sembra */
  sotto: string
  /** come rispondere, in parole semplici */
  risposta: string
  /** la domanda con cui si rimette la conversazione sul suo problema */
  domanda: string
  /** cosa NON dire */
  evita?: string
}

export type GruppoDomande = { id: string; titolo: string; scopo: string; domande: string[] }

export type PainPoint = {
  id: string
  titolo: string
  /** come lo racconta il lead, con le sue parole */
  come: string
  /** cosa gli costa non risolverlo */
  conseguenza: string
  /** la domanda per farlo emergere */
  domanda: string
}

/** L'obiettivo di ogni prima chiamata: fissare l'audit gratuito. */
export type Audit = {
  titolo: string
  cosaE: string
  perche: string
  come: string[]
  frase: string
  /** cosa dire se il lead chiede quanto costa: non è un'obiezione, e non si risponde con una cifra */
  seChiedonoCosti: string
}

export type Percorso = {
  tipo: TipoLead
  nome: string
  chi: string
  cosaCerca: string
  painPoint: PainPoint[]
  gruppi: GruppoDomande[]
  obiezioni: Obiezione[]
  audit: Audit
}

const growth: Percorso = {
  tipo: 'growth',
  nome: 'Lead Growth',
  chi: 'Un’impresa che ha lasciato il suo contatto di sua volontà: vuole più clienti e più vendite, e ha un’esigenza viva adesso.',
  cosaCerca: 'Vendere di più senza erodere i margini. Non gli interessa «fare marketing»: gli interessa che le richieste diventino clienti che pagano. Like e follower non pagano gli stipendi.',
  painPoint: [
    { id: 'pg-pochi', titolo: 'Pochi contatti, e a periodi alterni', come: '«Un mese lavoriamo tanto, il mese dopo il telefono non squilla.»', conseguenza: 'Non riesce a pianificare: assunzioni, acquisti e ferie dipendono dal caso.', domanda: 'Negli ultimi sei mesi, quanti contatti nuovi vi sono arrivati mese per mese? Sono stati regolari?' },
    { id: 'pg-qualita', titolo: 'Contatti che non sono quelli giusti', come: '«Mi chiamano in tanti, ma sono curiosi o chiedono cose che non facciamo.»', conseguenza: 'Il tempo va in preventivi che non diventano vendite.', domanda: 'Mi descrive l’ultimo contatto che avrebbe voluto avere e quello che invece le ha fatto perdere tempo?' },
    { id: 'pg-passaparola', titolo: 'Dipendenza dal passaparola o da pochi clienti', come: '«I clienti arrivano da chi ci conosce.»', conseguenza: 'Se due o tre clienti rallentano, il fatturato lo sente subito.', domanda: 'Quanta parte del lavoro viene dai primi tre clienti?' },
    { id: 'pg-ads', titolo: 'Soldi spesi in pubblicità senza capire cosa ha reso', come: '«Abbiamo fatto qualche campagna, ma non so dire se è servita.»', conseguenza: 'Non sa cosa tenere e cosa togliere, e smette di investire per paura.', domanda: 'Se le chiedessi quanto vi è costato ogni contatto, o ogni cliente, saprebbe rispondermi?' },
    { id: 'pg-social', titolo: 'Social curati, ma nessun cliente', come: '«Postiamo, abbiamo seguaci, ma alle vendite non arriva niente.»', conseguenza: 'Tempo e denaro per una vetrina che non porta richieste.', domanda: 'Dalle richieste che avete avuto nell’ultimo anno, quante sono arrivate dai social?' },
    { id: 'pg-margini', titolo: 'Margini che si assottigliano', come: '«Per vincere ci tocca abbassare il prezzo.»', conseguenza: 'Si vende di più, ma si guadagna meno: crescere diventa un problema.', domanda: 'Quali prodotti o servizi vi lasciano il margine migliore? E quali vendete quasi a costo?' },
    { id: 'pg-seguito', titolo: 'Contatti che arrivano e si perdono', come: '«Si risponde quando si può; i preventivi restano lì.»', conseguenza: 'Una parte delle richieste si raffredda senza che nessuno se ne accorga.', domanda: 'Quando arriva una richiesta, chi la prende, in quanto tempo, e chi la richiama se non risponde?' },
    { id: 'pg-strategia', titolo: 'Nessun piano su chi cercare', come: '«Facciamo quello che capita.»', conseguenza: 'Ogni azione è un tentativo: non si accumula niente.', domanda: 'Chi sono i clienti con cui lavorate meglio, e quanti ne vorreste?' },
  ],
  gruppi: [
    {
      id: 'g-clienti', titolo: 'Chi sono i suoi clienti', scopo: 'Capire a chi vende e quali clienti conviene cercare. Senza questo non c’è un piano.',
      domande: [
        'Mi descrive il suo cliente ideale: chi è, dove si trova, cosa compra?',
        'Quali sono i clienti con cui lavorate meglio, e perché?',
        'Quanti clienti nuovi vi servirebbero ogni mese per stare tranquilli?',
        'Ci sono clienti che non vorreste, e che oggi vi arrivano comunque?',
      ],
    },
    {
      id: 'g-margini', titolo: 'I margini, prima di tutto', scopo: 'Investire in pubblicità ha senso solo dove si guadagna. Qui si capisce dove conviene puntare.',
      domande: [
        'Su quali prodotti o servizi guadagnate di più?',
        'C’è qualcosa che vendete a margine basso, e che vi porta lavoro ma non utile?',
        'Se arrivassero più richieste, riuscireste a servirle senza perdere qualità?',
        'Quanto conta per voi la stagionalità: ci sono mesi in cui vi serve vendere di più?',
      ],
    },
    {
      id: 'g-oggi', titolo: 'Come trova clienti oggi', scopo: 'Vedere da dove arrivano i contatti adesso, e cosa succede dopo che arrivano.',
      domande: [
        'Da dove vi arrivano i clienti oggi: passaparola, rappresentanti, sito, social, altro?',
        'Quando arriva una richiesta, chi risponde e in quanto tempo?',
        'Su dieci preventivi che mandate, quanti si trasformano in vendita?',
        'Sapete dire quanti contatti arrivano in un mese normale?',
      ],
    },
    {
      id: 'g-esperienze', titolo: 'Cosa ha già provato', scopo: 'Scoprire le delusioni passate: è lì che nascono quasi tutte le obiezioni.',
      domande: [
        'Avete già fatto pubblicità online o sui social? Con quale risultato?',
        'Cosa non ha funzionato, secondo lei? E cosa invece sì?',
        'Vi hanno mai mostrato dei numeri a fine mese? Vi sono sembrati chiari?',
        'Cosa vi ha spinto a lasciare il contatto proprio adesso?',
      ],
    },
    {
      id: 'g-obiettivi', titolo: 'Obiettivo e decisione', scopo: 'Trasformare «voglio crescere» in un obiettivo e capire chi partecipa. Le cifre non si trattano in questa chiamata: si vedono nell’audit.',
      domande: [
        'Tra sei mesi, cosa dovrebbe essere cambiato perché lei dica «è andata bene»?',
        'Oltre a lei, chi partecipa alle decisioni su questo tema?',
        'C’è un periodo dell’anno in cui vi serve ottenere risultati?',
      ],
    },
  ],
  audit: {
    titolo: 'Fissa l’audit gratuito',
    cosaE: 'Una call senza impegno in cui raccogliamo informazioni sull’azienda per capire le esigenze. Dopo l’audit sviluppiamo una proposta commerciale su misura, in base al budget che l’azienda ci indica.',
    perche: 'Il lead ha lasciato il contatto di sua volontà e ha un’esigenza viva. Lo scopo di questa chiamata non è convincerlo né parlare di cifre: è fissare l’audit.',
    come: [
      'Riprendi il motivo per cui ha lasciato il contatto, con le sue parole.',
      'Fai due o tre domande dal gruppo «Margini» e «Come trova clienti oggi».',
      'Collega ciò che ha detto all’audit: «per rispondere bene mi servono più informazioni».',
      'Proponi due date precise e chiedi chi altro deve partecipare.',
      'Conferma data, ora e chi partecipa, e scrivilo nel lead.',
    ],
    frase: '«Per capire se e come possiamo esserle utili mi serve conoscere meglio la vostra situazione. Facciamo un audit gratuito: una call in cui raccogliamo le informazioni e, solo dopo, sviluppiamo una proposta su misura. Le va meglio martedì o giovedì?»',
    seChiedonoCosti: 'Non si risponde con una cifra. Le proposte sono su misura, come un vestito, in base al budget che l’azienda può mettere a disposizione. Si parte dai margini, prima di investire in pubblicità, e si seguono piani dettagliati per trovare clienti e arrivare alle vendite. Per questo serve l’audit: «proprio per costruirla sul vostro budget ho bisogno di conoscervi meglio».',
  },
  obiezioni: [
    {
      id: 'g-provato', frase: '«Ho già provato con la pubblicità e non ha funzionato.»',
      sotto: 'Ha speso senza vedere clienti e teme di ripetere l’errore. Spesso il problema non era la pubblicità, ma come era impostata o cosa succedeva dopo il contatto.',
      risposta: 'Non difenda il settore, faccia domande. Scopra cosa è stato fatto, per quanto tempo e come venivano gestiti i contatti. Poi spieghi la differenza: qui si parte dai margini e da un piano dettagliato, si misura ogni mese e si corregge. Una campagna non si accende e si dimentica.',
      domanda: 'Mi racconta com’è andata? Quanto tempo è durata, e cosa succedeva quando arrivava un contatto?',
      evita: 'Non dire «quelli di prima hanno sbagliato»: parla male di qualcuno che non può rispondere e mette il cliente sulla difensiva.',
    },
    {
      id: 'g-come', frase: '«Ma concretamente cosa fate?»',
      sotto: 'Vuole capire il metodo, non ascoltare slogan. È un buon segno: sta già immaginando di lavorare con noi.',
      risposta: 'Spieghi il percorso in tre passi: capire chi sono i clienti che conviene cercare e dove si guadagna; costruire un piano dettagliato per trovarli e portarli fino alla vendita; misurare ogni mese e correggere. Il dettaglio dipende dalla sua situazione, ed è ciò che si vede nell’audit gratuito.',
      domanda: 'Quale parte vi interessa capire meglio: come troviamo i clienti, o cosa succede dopo che arrivano?',
    },
    {
      id: 'g-misura', frase: '«Come fate a sapere se funziona?»',
      sotto: 'Ha paura di non capire i numeri e di dover credere sulla parola.',
      risposta: 'Si misurano contatti, preventivi e vendite, non like o visualizzazioni. Ogni mese si guarda insieme cosa è arrivato, da dove e cosa ha reso, e si decide cosa tenere e cosa cambiare.',
      domanda: 'Quali due o tre numeri vi farebbero dire «sta funzionando»?',
    },
    {
      id: 'g-qualita', frase: '«E se mi arrivano contatti che non servono?»',
      sotto: 'Ha già ricevuto richieste da curiosi e teme di rivivere la stessa perdita di tempo.',
      risposta: 'Il piano parte proprio dal chiarire chi è il cliente giusto, quello che dà margine. Gli annunci e le pagine si costruiscono per attrarre quello, e per scoraggiare gli altri. Si controlla la qualità dei contatti ogni mese e si corregge.',
      domanda: 'Come riconosce subito un contatto che vale la pena seguire?',
    },
    {
      id: 'g-passaparola', frase: '«Lavoro con il passaparola.»',
      sotto: 'Oggi funziona e non vede il rischio. Il passaparola non si può accelerare né prevedere.',
      risposta: 'Dia ragione: il passaparola è il canale migliore. Poi mostri il limite: dipende da pochi clienti e non si controlla. Un canale in più non lo sostituisce, lo protegge nei mesi in cui rallenta.',
      domanda: 'Se i clienti che vi mandano lavoro rallentassero per tre mesi, cosa succederebbe?',
    },
    {
      id: 'g-altri', frase: '«Ho già qualcuno che mi segue.»',
      sotto: 'Non vuole creare imbarazzo con chi lavora già con lui, o non sa cosa cambierebbe.',
      risposta: 'Non chieda di sostituire nessuno. Chieda cosa ottiene oggi e cosa vorrebbe in più. L’audit non impegna e non toglie niente a chi lavora con lui: è un modo per avere un secondo sguardo.',
      domanda: 'Cosa vi porta oggi, in numeri? Cosa vorreste che facesse e non fa?',
      evita: 'Non screditare il fornitore attuale.',
    },
    {
      id: 'g-garanzia', frase: '«Mi garantite dei risultati?»',
      sotto: 'Ha paura di investire e non vedere niente. Vuole sentirsi al sicuro.',
      risposta: 'Sia onesto: nessuno può garantire le vendite, perché dipendono anche dall’offerta e da come si seguono i contatti. Ciò che si garantisce è il metodo: si parte dai margini, si segue un piano dettagliato, si misura ogni mese. Chi promette il risultato sicuro sta vendendo una speranza.',
      domanda: 'Quali numeri vi farebbero dire, dopo qualche mese, che stiamo andando nella direzione giusta?',
      evita: 'Non promettere clienti, contatti o percentuali.',
    },
    {
      id: 'g-tempo', frase: '«Non ho tempo / non ho nessuno che gestisca i contatti.»',
      sotto: 'Teme che il lavoro in più ricada su di lui.',
      risposta: 'È proprio il punto: avere più contatti è inutile se nessuno risponde. Nel piano si chiarisce chi li riceve e come. Il lavoro di campagna e di misura è nostro; a lui chiediamo di rispondere in fretta a chi chiede informazioni.',
      domanda: 'Quando arriva una richiesta, chi la legge per primo? Cosa gli servirebbe per rispondere in giornata?',
    },
    {
      id: 'g-settore', frase: '«Il mio settore è particolare, online non funziona.»',
      sotto: 'Pensa che il suo mercato non si trovi in rete. A volte è vero, più spesso non ha mai provato bene.',
      risposta: 'Non contraddica. Chieda come si informano i suoi clienti prima di comprare: quasi sempre cercano su Google, guardano i social o chiedono a conoscenti. Che il suo settore sia particolare è proprio il motivo per fare un audit: serve a capirlo prima di decidere qualsiasi cosa.',
      domanda: 'Quando un cliente vi conosce per la prima volta, dove pensa che vi abbia cercati?',
    },
    {
      id: 'g-social', frase: '«Mi serve esserci sui social, devo avere più follower.»',
      sotto: 'Pensa che la visibilità porti vendite. Ha visto altri farlo e vuole non restare indietro.',
      risposta: 'Chiarisca subito la posizione: a noi non interessano i like né i follower, perché non pagano gli stipendi. Ci interessano contatti e vendite. I social servono dove portano richieste, e si valutano solo in base a quelle.',
      domanda: 'Dalle richieste che avete ricevuto finora, quante vengono davvero dai social?',
    },
    {
      id: 'g-pensarci', frase: '«Devo pensarci / ne parlo con il mio socio.»',
      sotto: 'Può essere vero, o un modo gentile per prendere tempo. Se non si capisce il motivo, il lead si raffredda.',
      risposta: 'Accetti, e porti la conversazione sull’audit: non impegna e dà al socio le informazioni per decidere. Proponga una data precisa e inviti il socio a partecipare.',
      domanda: 'Facciamo l’audit gratuito, con il suo socio, così decidete con le informazioni in mano? Le va meglio martedì o giovedì?',
      evita: 'Non lasciarlo andare senza una data. «Vi richiamo io» è un lead che si raffredda.',
    },
  ],
}

const digital: Percorso = {
  tipo: 'digital',
  nome: 'Lead Digital',
  chi: 'Un’impresa che ha lasciato il suo contatto di sua volontà: vuole lavorare meglio con strumenti digitali e ha un’esigenza viva, di solito un problema che ogni giorno le fa perdere tempo.',
  cosaCerca: 'Meno tempo perso, meno errori, informazioni in ordine. Uno strumento digitale deve portare un beneficio economico: altrimenti resta solo un bel programma.',
  painPoint: [
    { id: 'pd-dati', titolo: 'Dati sparsi in più posti', come: '«Le informazioni sono su Excel, WhatsApp, e-mail e nella testa di qualcuno.»', conseguenza: 'Per trovare un dato si perde tempo, e due persone possono dire cose diverse.', domanda: 'Dove tenete oggi clienti, preventivi e ordini? Quanto ci mettete a ritrovare una pratica vecchia?' },
    { id: 'pd-doppio', titolo: 'Lo stesso dato riscritto più volte', come: '«Quando arriva un ordine lo scrivo qui, poi lo riporto là, poi in fattura.»', conseguenza: 'Ore perse ogni settimana e più possibilità di errore.', domanda: 'Quante volte viene ricopiata la stessa informazione dalla richiesta alla fattura?' },
    { id: 'pd-errori', titolo: 'Errori e ritardi', come: '«Ordini sbagliati, consegne in ritardo, fatture da correggere.»', conseguenza: 'Costi nascosti, clienti scontenti, tempo speso a rimediare.', domanda: 'Quali errori vi capitano più spesso, e quanto costano quando succedono?' },
    { id: 'pd-numeri', titolo: 'Nessuna visibilità sui numeri', come: '«Per sapere come stiamo andando devo chiedere in giro o aspettare fine mese.»', conseguenza: 'Si decide a sensazione: margini, commesse e magazzino non sono sotto controllo.', domanda: 'Quali numeri vorrebbe vedere ogni mattina, e oggi non riesce a vedere?' },
    { id: 'pd-isole', titolo: 'Programmi che non comunicano fra loro', come: '«Abbiamo il gestionale, il sito e altri programmi, ma ognuno fa per conto suo.»', conseguenza: 'Il lavoro che i programmi dovrebbero evitare lo fanno le persone, a mano.', domanda: 'Quali strumenti usate e quali di questi vorreste vedere collegati?' },
    { id: 'pd-abbandono', titolo: 'Software comprato e poco usato', come: '«Abbiamo un programma, ma in pratica usiamo ancora i fogli.»', conseguenza: 'Si è già speso, senza ottenere il beneficio. Il problema era quasi sempre la formazione.', domanda: 'Cosa è successo dopo l’acquisto: chi ha formato le persone, e cosa è rimasto inutilizzato?' },
    { id: 'pd-persona', titolo: 'Dipendenza da una persona che «sa come funziona»', come: '«Solo lei sa dove sono le cose.»', conseguenza: 'Se è assente, o se lascia l’azienda, l’attività rallenta.', domanda: 'Se quella persona fosse assente una settimana, cosa succederebbe?' },
    { id: 'pd-logistica', titolo: 'Logistica e magazzino difficili da seguire', come: '«Non sappiamo con certezza cosa c’è, cosa è partito e cosa è in ritardo.»', conseguenza: 'Scorte sbagliate, spedizioni da rincorrere, clienti che chiedono dove sono i loro ordini.', domanda: 'Come tracciate oggi merci, spedizioni e consegne?' },
  ],
  gruppi: [
    {
      id: 'd-oggi', titolo: 'Come lavora oggi', scopo: 'Vedere i processi veri: dove sono i dati, chi li tocca, dove si perde tempo.',
      domande: [
        'Mi racconta una giornata tipo: cosa fate dalla richiesta di un cliente fino alla fattura?',
        'Quali attività vi fanno perdere più tempo ogni settimana?',
        'Succede che un’informazione vada persa o che due persone facciano la stessa cosa?',
        'Cosa vi ha spinto a lasciare il contatto proprio adesso?',
      ],
    },
    {
      id: 'd-sistemi', titolo: 'Sistemi e CRM che usa già', scopo: 'Prima di proporre qualcosa va chiesto cosa c’è già: noi ci colleghiamo ai sistemi esistenti, non li buttiamo via.',
      domande: [
        'Usate un gestionale o un CRM? Quale? Molte aziende usano Passepartout: è il vostro caso?',
        'Come vi trovate? Cosa funziona bene e cosa vi dà fastidio?',
        'Avete una logistica o un magazzino da gestire? Come tenete traccia di merci e spedizioni?',
        'Quali altri sistemi digitali usate: e-commerce, fatturazione, posta, strumenti per i commerciali?',
        'Questi sistemi parlano fra loro, o i dati vanno riportati a mano?',
      ],
    },
    {
      id: 'd-persone', titolo: 'Le persone e la formazione', scopo: 'Uno strumento che nessuno usa è un costo. Qui si capisce se funzionerà, e quanta formazione servirà.',
      domande: [
        'Quante persone lo userebbero ogni giorno, e che ruolo hanno?',
        'Come reagiscono in azienda quando si introduce una cosa nuova?',
        'Avete mai fatto formazione sugli strumenti che usate? Come è andata?',
        'Chi, da voi, potrebbe farsi carico del progetto e dire «questo va bene, questo no»?',
      ],
    },
    {
      id: 'd-beneficio', titolo: 'Il beneficio che si aspetta', scopo: 'Uno strumento deve portare benefici economici: se non si sa quali, resta un bel programma. Qui si cerca il numero che cambia.',
      domande: [
        'Se il sistema funzionasse perfettamente, cosa cambierebbe nel vostro lavoro?',
        'Quanto tempo, o quanti errori, vorreste togliere ogni settimana?',
        'Quale numero dovrebbe migliorare perché diciate «è stato utile»?',
        'C’è una scadenza, come una stagione o un cambio di organizzazione?',
      ],
    },
    {
      id: 'd-decisione', titolo: 'Come si decide', scopo: 'Chi partecipa alla decisione e cosa serve vedere. Le cifre si vedono nell’audit, non in questa chiamata.',
      domande: [
        'Oltre a lei, chi partecipa alla decisione?',
        'Serve vedere un esempio o una prova prima di partire?',
        'Meglio un progetto unico o un percorso a tappe?',
      ],
    },
  ],
  audit: {
    titolo: 'Fissa l’audit gratuito',
    cosaE: 'Una call senza impegno in cui raccogliamo informazioni sull’azienda: come lavora, quali sistemi usa, dove perde tempo. Dopo l’audit sviluppiamo una proposta commerciale su misura, in base al budget che l’azienda ci indica.',
    perche: 'Il lead ha lasciato il contatto di sua volontà e ha un’esigenza viva. Lo scopo di questa chiamata non è presentare una soluzione né parlare di cifre: è fissare l’audit.',
    come: [
      'Riprendi il motivo per cui ha lasciato il contatto, con le sue parole.',
      'Chiedi quali sistemi usa già (CRM, gestionale, logistica) e come si trova: è la parte che serve di più.',
      'Collega ciò che ha detto all’audit: «per proporle qualcosa di utile devo vedere come lavorate».',
      'Proponi due date precise e chiedi chi usa gli strumenti ogni giorno: è bene che partecipi.',
      'Conferma data, ora e chi partecipa, e scrivilo nel lead.',
    ],
    frase: '«Prima di proporle qualcosa vorrei capire come lavorate e che strumenti usate oggi. Facciamo un audit gratuito: una call in cui raccogliamo le informazioni e, solo dopo, sviluppiamo una proposta su misura. Si può collegare a ciò che avete già. Le va meglio martedì o giovedì?»',
    seChiedonoCosti: 'Non si risponde con una cifra. Le proposte sono su misura, come un vestito, in base al budget che l’azienda può mettere a disposizione. Uno strumento va dimensionato sul beneficio economico che porta, altrimenti resta un bel programma. Per questo serve l’audit: «per costruirla sul vostro budget devo prima vedere come lavorate».',
  },
  obiezioni: [
    {
      id: 'd-passepartout', frase: '«Uso già Passepartout (o un altro gestionale): lo dovete sostituire?»',
      sotto: 'Teme di dover buttare via ciò che ha, di rifare tutto e di perdere i dati.',
      risposta: 'No: il punto è proprio il contrario. Possiamo collegarci ai sistemi che ha già, e partire da ciò che funziona. Prima si capisce come lo usa e cosa manca, poi si decide cosa collegare e cosa aggiungere. Si vede nell’audit.',
      domanda: 'Come vi trovate con il gestionale? Cosa fate ancora fuori dal programma, a mano?',
      evita: 'Non proporre di sostituirlo prima di averne visto l’uso.',
    },
    {
      id: 'd-formazione', frase: '«Chi forma il mio personale?»',
      sotto: 'Ha già visto strumenti arrivare e non essere usati. La preoccupazione è giusta.',
      risposta: 'La formazione è parte del lavoro e non finisce alla consegna: è continuativa. Il personale viene accompagnato nell’uso, si raccolgono le difficoltà e si migliora lo strumento. Uno strumento che nessuno usa non porta nessun beneficio.',
      domanda: 'Com’è andata l’ultima volta che avete introdotto un programma nuovo? Cosa è mancato?',
    },
    {
      id: 'd-ritorno', frase: '«Come faccio a sapere che mi servirà davvero?»',
      sotto: 'Teme di avere un bel programma senza un ritorno.',
      risposta: 'È il criterio con cui lavoriamo: uno strumento digitale deve portare un beneficio economico, altrimenti rimane solo un bel programma. Nell’audit si individuano i numeri che devono cambiare, come ore risparmiate, errori evitati, margini che si vedono, e si valuta tutto in base a quelli.',
      domanda: 'Quale numero dovrebbe migliorare perché diciate «è stato utile»?',
    },
    {
      id: 'd-excel', frase: '«Usiamo Excel e funziona.»',
      sotto: 'Ha costruito un suo sistema e lo conosce. Cambiare vuol dire ammettere che non è perfetto.',
      risposta: 'Riconosca che un foglio ben fatto è un buon punto di partenza. Poi chieda cosa succede quando qualcosa va storto: due versioni dello stesso file, un dato cancellato, una sola persona che sa come funziona. Non si propone di buttare il lavoro fatto, ma di dargli una base più sicura.',
      domanda: 'Se la persona che tiene quel file fosse assente una settimana, cosa succederebbe?',
    },
    {
      id: 'd-team', frase: '«Il mio team non lo userà, non sono tecnologici.»',
      sotto: 'Ha già visto strumenti comprati e abbandonati.',
      risposta: 'È la preoccupazione giusta, e va presa sul serio: lo strumento si progetta partendo da come lavorano le persone, non il contrario, e si accompagna con una formazione che continua nel tempo. Chiediamo di coinvolgere due o tre di loro fin dall’inizio.',
      domanda: 'Chi, in azienda, è quello che si lamenta di più dei processi attuali? Sarebbe un buon primo utente?',
    },
    {
      id: 'd-vincolo', frase: '«Ho paura di restare legato a voi e di perdere i miei dati.»',
      sotto: 'Teme di non poter più uscire.',
      risposta: 'Sia trasparente: i dati sono del cliente, e va spiegato in modo semplice dove stanno, chi vi accede e come si possono esportare. Questi punti devono essere scritti nell’accordo. Se il cliente è rassicurato su questo, la preoccupazione cala.',
      domanda: 'Quali garanzie vi servirebbe vedere scritte per sentirvi tranquilli sui vostri dati?',
      evita: 'Non promettere a voce cose che non stanno nell’accordo.',
    },
    {
      id: 'd-tempo', frase: '«Quanto ci vuole? Non posso fermare l’azienda.»',
      sotto: 'Teme che il cambio blocchi il lavoro e che il suo tempo non basti.',
      risposta: 'Spieghi che si lavora a tappe: si comincia da una parte piccola che dia un beneficio subito e si va avanti senza fermare l’attività. I tempi dipendono dal progetto e li stabilisce chi lo ha valutato: non li prometta al primo incontro.',
      domanda: 'Qual è la parte che vi pesa di più? Se partissimo solo da quella?',
      evita: 'Non dire un tempo di consegna se non lo hai avuto da chi realizza il lavoro.',
    },
    {
      id: 'd-parente', frase: '«Mio nipote / un amico mi fa il sito o il programma.»',
      sotto: 'Pensa di risolvere in casa, e magari per la prima versione è vero.',
      risposta: 'Non sminuisca. Faccia emergere ciò che viene dopo la consegna: chi lo aggiorna, chi risponde se si blocca, chi forma le persone, cosa succede se la persona non c’è più. Un progetto non finisce quando è online: va mantenuto.',
      domanda: 'Se tra un anno serve una modifica, a chi la chiedete? E se non risponde?',
    },
    {
      id: 'd-gia', frase: '«Ho già un software ma non mi piace.»',
      sotto: 'È un’ottima notizia: ha già il bisogno e sa cosa non vuole.',
      risposta: 'Questo è un lead caldo. Chieda con calma cosa non funziona. Può essere un problema di configurazione, di formazione o di strumento sbagliato: capirlo prima evita di cambiare per niente, e spesso basta collegarlo meglio.',
      domanda: 'Cosa vorreste che facesse e non fa? Quale schermata aprite e pensate «ecco, di nuovo»?',
    },
    {
      id: 'd-demo', frase: '«Voglio vedere prima un esempio.»',
      sotto: 'Vuole ridurre il rischio. È una richiesta sana.',
      risposta: 'Accetti volentieri e proponga di partire dall’audit, così l’esempio è vicino al suo caso. Chiarisca che un esempio mostra come funziona, non come sarà il suo: il suo si disegna partendo dai suoi processi.',
      domanda: 'Quale parte del vostro lavoro vorreste vedere risolta in una demo, così costruiamo l’esempio su quella?',
    },
    {
      id: 'd-ai', frase: '«L’intelligenza artificiale è una moda, non mi fido.»',
      sotto: 'Ha sentito promesse esagerate e teme errori o rischi sui dati.',
      risposta: 'Sia concreto e prudente: l’AI serve per cose precise, come riassumere, classificare, preparare bozze, dove un errore si nota e si corregge. Non sostituisce le persone né decide da sola. Si parte da un caso piccolo, con una persona che controlla il risultato.',
      domanda: 'Quali attività ripetitive fate oggi a mano che vi sembra assurdo non poter delegare?',
      evita: 'Non vendere l’AI come magia: aumenta la diffidenza.',
    },
    {
      id: 'd-socio', frase: '«Devo parlarne con il commercialista / il socio.»',
      sotto: 'Può servire davvero, soprattutto se il progetto tocca fatture o dati contabili.',
      risposta: 'Lo accolga come un passo utile e proponga di portarli all’audit gratuito, così rispondiamo direttamente alle loro domande. Se c’è un tema di integrazione con la contabilità, farlo in anticipo evita ripensamenti.',
      domanda: 'Facciamo l’audit con loro, così rispondiamo direttamente alle loro domande? Le va meglio martedì o giovedì?',
    },
  ],
}

export const PERCORSI: Record<TipoLead, Percorso> = { growth, digital }

/* ───────────────────────── Know-how TwoBee ───────────────────────── */

export type Area = {
  id: 'growth' | 'marketing' | 'digital'
  nome: string
  domanda: string
  spiega: string
  esempio: string
  servizi: string[]
  perChi: string
  porta: string
}

/** Le tre aree dei progetti, con le parole di chi non è del settore. I servizi sono quelli del catalogo interno. */
export const AREE: Area[] = [
  {
    id: 'growth', nome: 'Growth', domanda: 'Come trovo nuovi clienti?',
    spiega: 'Mettiamo in piedi un sistema che porta all’impresa persone interessate a comprare e le fa arrivare fino a una richiesta, un preventivo o un acquisto. Si lavora con la pubblicità online e con un percorso che parte dal primo clic e arriva al contatto.',
    esempio: 'Un’impresa edile vuole più richieste di preventivo per ristrutturazioni. Creiamo annunci mirati e una pagina che raccoglie le richieste. Ogni mese guardiamo quante ne sono arrivate e quante si sono trasformate in lavori.',
    servizi: ['Lead generation: contatti di persone realmente interessate', 'E-commerce: vendere i prodotti online', 'Awareness: farsi conoscere dove stanno i clienti giusti'],
    perChi: 'Imprese che hanno un’offerta chiara e vogliono più richieste o più vendite.',
    porta: 'Richieste di contatto, preventivi, vendite online: numeri che si leggono ogni mese.',
  },
  {
    id: 'marketing', nome: 'Marketing', domanda: 'Come mi faccio conoscere e scegliere?',
    spiega: 'Curiamo come l’impresa si presenta: i social, il marchio, il sito, gli eventi. Serve a far capire chi è, cosa fa e perché fidarsi, così che chi la incontra la ricordi e la scelga.',
    esempio: 'Un ristorante vuole essere riconoscibile e pieno nei weekend. Gestiamo i suoi social con un piano editoriale, curiamo le immagini e il sito con il menu e le prenotazioni.',
    servizi: ['Social media management: pubblicare e gestire i profili con un piano', 'Branding: nome, logo e stile riconoscibile', 'Sito web: la vetrina online dell’impresa', 'Eventi: occasioni per incontrare i clienti di persona'],
    perChi: 'Imprese che vogliono costruire reputazione e farsi riconoscere, a partire da una base solida.',
    porta: 'Presenza curata e coerente, che aiuta chi vi incontra a fidarsi.',
  },
  {
    id: 'digital', nome: 'Digital', domanda: 'Come lavoro meglio, con meno fatica?',
    spiega: 'Costruiamo strumenti digitali che sostituiscono il lavoro a mano: un sistema per gestire clienti e ordini, una piattaforma su misura, soluzioni con l’intelligenza artificiale. Serve a far perdere meno tempo e a far fare meno errori.',
    esempio: 'Un’impresa gestisce clienti e commesse su fogli sparsi. Costruiamo un unico sistema in cui tutto è collegato: la richiesta del cliente diventa un preventivo, poi un ordine, poi una fattura, senza ricopiare niente.',
    servizi: ['Digitalizzazione con CRM: un unico posto per clienti, offerte e ordini', 'Piattaforme su misura, anche con l’intelligenza artificiale', 'Siti e portali dove il cliente può fare operazioni da solo'],
    perChi: 'Imprese con processi ripetitivi, dati sparsi o un’attività che cresce più in fretta degli strumenti.',
    porta: 'Ore risparmiate, meno errori, informazioni sempre aggiornate e ritrovabili.',
  },
]

export type Passo = { n: number; titolo: string; testo: string }

/** Come si lavora dal primo incontro in poi, nelle parole che il commerciale può ripetere al cliente. */
export const PERCORSO_CLIENTE: Passo[] = [
  { n: 1, titolo: 'Ascolto', testo: 'Un primo incontro per capire l’impresa, cosa vende, a chi e dove perde tempo o clienti. Si ascolta prima di proporre.' },
  { n: 2, titolo: 'Proposta e accordo', testo: 'Si scrive cosa si farà, per quanto tempo e quanto costa. L’accordo dice anche quando si paga, così non ci sono sorprese.' },
  { n: 3, titolo: 'Avvio dei lavori', testo: 'Si apre il progetto con un referente e un calendario di tappe. Il cliente sa chi fa cosa e per quando.' },
  { n: 4, titolo: 'Lavoro e aggiornamenti', testo: 'Il team lavora e tiene aggiornato il cliente. Le tappe sono visibili e ogni consegna viene confermata insieme.' },
  { n: 5, titolo: 'Misura e miglioramento', testo: 'Si guardano i numeri, si decide cosa correggere e cosa continuare. Il rapporto prosegue se porta valore.' },
]

export type Passaggio = { nome: string; cosa: string; esempio: string }

/** L’imbuto: da chi non ti conosce a chi compra. Serve a far capire dove lavoriamo. */
export const IMBUTO: Passaggio[] = [
  { nome: 'Sconosciuti', cosa: 'Persone che potrebbero comprare, ma non sanno che l’impresa esiste.', esempio: 'Chi cerca «ristrutturazione casa» su Google.' },
  { nome: 'Interessati', cosa: 'Hanno visto l’impresa e hanno mostrato attenzione: un clic, un profilo seguito, una visita.', esempio: 'Aprono il sito e guardano i lavori fatti.' },
  { nome: 'Contatti', cosa: 'Hanno lasciato i propri dati o chiesto informazioni. Si chiamano «lead».', esempio: 'Compilano il modulo per un preventivo.' },
  { nome: 'Trattative', cosa: 'L’impresa ha parlato con loro e sta preparando una proposta.', esempio: 'Sopralluogo e preventivo in corso.' },
  { nome: 'Clienti', cosa: 'Hanno comprato. Il lavoro vero comincia qui: farli tornare e farli parlare bene.', esempio: 'Firmano e il lavoro parte.' },
]

export type Voce = { termine: string; significa: string }

/** Le parole che il cliente usa e che chi parte da zero deve sapere subito. */
export const GLOSSARIO: Voce[] = [
  { termine: 'Lead', significa: 'Una persona o un’impresa che ha mostrato interesse e di cui abbiamo un contatto. Non è ancora un cliente.' },
  { termine: 'Funnel (imbuto)', significa: 'Il percorso che una persona fa da «non ti conosco» a «ho comprato». Si chiama imbuto perché a ogni passaggio ne restano meno.' },
  { termine: 'Campagna', significa: 'Un periodo in cui si fa pubblicità online con un obiettivo preciso, per esempio ricevere richieste di preventivo.' },
  { termine: 'Budget pubblicitario', significa: 'I soldi che vanno alle piattaforme (come Google o Meta) per mostrare gli annunci. È diverso dal compenso per il nostro lavoro.' },
  { termine: 'Conversione', significa: 'Quando una persona fa l’azione che ci interessa: compila un modulo, chiama, compra. Il «tasso di conversione» è su cento visitatori, quanti la fanno.' },
  { termine: 'CRM', significa: 'Un programma dove l’impresa tiene in ordine clienti, contatti, offerte e ordini, al posto di fogli e messaggi sparsi.' },
  { termine: 'Piano editoriale', significa: 'Il calendario di cosa si pubblica sui social e quando.' },
  { termine: 'Branding', significa: 'Come un’impresa si presenta: nome, logo, colori, modo di parlare. Serve a farsi riconoscere e ricordare.' },
  { termine: 'Sito vetrina / e-commerce', significa: 'Il primo presenta l’impresa; il secondo permette di comprare direttamente online.' },
  { termine: 'Intelligenza artificiale (AI)', significa: 'Programmi che sanno fare compiti come riassumere testi o classificare richieste. Aiutano le persone, non le sostituiscono.' },
]

export type Settore = { nome: string; esempio: string }

/** Settori in cui lavoriamo oggi: descritti per categoria, senza nominare i clienti. */
export const SETTORI: Settore[] = [
  { nome: 'Edilizia e costruzioni', esempio: 'Imprese che vogliono nuovi cantieri e un sito che mostri i lavori.' },
  { nome: 'Ristorazione e ospitalità', esempio: 'Locali e strutture che vogliono prenotazioni e una presenza curata.' },
  { nome: 'Moda e artigianato', esempio: 'Sartorie e botteghe che vendono anche online.' },
  { nome: 'Servizi industriali', esempio: 'Aziende B2B che vogliono ordine nei clienti e nelle commesse.' },
  { nome: 'Sicurezza e formazione sul lavoro', esempio: 'Società che offrono servizi alle imprese e cercano contatti qualificati.' },
  { nome: 'Arredo e ceramiche', esempio: 'Aziende e showroom che vogliono far conoscere i prodotti.' },
  { nome: 'Distribuzione e vending', esempio: 'Imprese che hanno bisogno di nuovi punti e di farsi conoscere.' },
]

export const PITCH = {
  trenta: 'TwoBee aiuta le imprese a trovare più clienti e a lavorare meglio con gli strumenti digitali. Partiamo sempre da un obiettivo concreto: più richieste, più vendite o meno tempo perso. Poi lo misuriamo ogni mese, insieme.',
  differenze: [
    'Proposte su misura, come un vestito, in base al budget dell’impresa: si parte dai margini e da piani dettagliati.',
    'Mettiamo per iscritto cosa si fa e quando si paga, prima di partire.',
    'I numeri si guardano ogni mese insieme al cliente.',
  ],
}
