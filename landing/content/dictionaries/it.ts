import type { Dictionary } from "../dictionary";

// L’italiano dà del tu, mai del Lei. Nessuno spazio prima di `?`: quella è
// tipografia francese. I termini di prodotto seguono il lessico fissato in
// `docs/I18N.md`.
const appStoreCta = "Scarica sull’App Store";

const it: Dictionary = {
  site: {
    titleDefault: "Pulpe: app di budget gratuita | Vedi quanto ti resterà",
    titleTemplate: "%s | Pulpe",
    description:
      "App di budget gratuita, senza abbonamento né pubblicità. Pianifica entrate, spese e risparmio: Pulpe ti mostra quanto ti resterà ogni mese, senza collegamento bancario.",
    socialImageAlt:
      "Pulpe proietta il tuo budget sull’anno e mostra quanto ti resterà",
    graphDescription:
      "Pulpe è un’app di budget annuale nata in Svizzera: gratuita, senza abbonamento, senza pubblicità e senza collegamento bancario. È open source, con licenza AGPL-3.0.",
    featureList: [
      "Pianificazione annuale",
      "Disponibile da spendere ogni mese",
      "Senza collegamento bancario",
      "Gratis, senza abbonamento né pubblicità",
      "Franchi svizzeri ed euro",
      "Open source (licenza AGPL-3.0)",
    ],
    socialCard: {
      headlineLead: "Sai con mesi di anticipo ",
      headlineHighlight: "quanto ti resterà.",
      subhead:
        "Tasse, vacanze, grandi acquisti: ogni spesa ha già il suo mese.",
      badge: "Gratis · Senza collegamento bancario",
    },
  },

  common: {
    skipToContent: "Vai al contenuto",
    appStoreCta,
  },

  header: {
    login: "Accedi",
    navAriaLabel: "Navigazione principale",
    mobileNavAriaLabel: "Navigazione mobile",
    menuLabel: "Menu",
    homeAriaLabel: "Pulpe, pagina iniziale",
    cta: "Crea il mio budget",
    appStoreCta,
    nav: {
      howItWorks: "Come funziona",
      platforms: "App",
      support: "Aiuto",
      whyFree: "Chi ha creato Pulpe?",
    },
  },

  footer: {
    tagline: "Il budget rivolto ai mesi che arrivano. Creato in Svizzera.",
    navAriaLabel: "Link utili",
    groups: {
      discover: "Scopri",
      help: "Aiuto",
      legal: "Note legali",
    },
    links: {
      source: "Codice sorgente",
      terms: "Condizioni",
      privacy: "Privacy",
      changelog: "Novità",
      support: "FAQ e tutorial",
      contact: "Contatti",
    },
  },

  home: {
    hero: {
      headline: "Le grandi spese? Le vedi arrivare.",
      subhead:
        "Prepara il budget per tutto l’anno e vedi quanto ti resta da spendere ogni mese.",
      cta: "Crea il mio budget gratis",
      ctaShort: "Crea il mio budget",
      appStoreCtaShort: "Scarica l’app",
      reassurance: "Gratis, senza pubblicità · Nessun accesso alla banca",
      demoCta: "Prova senza account",
      sceneAlt:
        "Un sentiero di montagna porta ai piedi del Cervino, nella luce della sera.",
      trailStart: "Di solito restano",
      trailStartShort: "Di solito",
      trailLeftShort: "Restano",
    },

    yearBoard: {
      title: "Il tuo anno",
      income: "Entrate",
      recurring: "Mensile",
      saving: "Risparmio",
      usual: "Disponibile abituale",
      upcoming: "in arrivo",
      left: "Ti resteranno",
      oneOffs: {
        tax: "Tasse",
        holidays: "Vacanze",
        christmas: "Natale",
      },
    },

    howItWorks: {
      heading: "Il tuo budget in tre passi.",
      screenAlt:
        "Pulpe in francese. A dicembre restano 1’289.50 CHF da spendere e cinque movimenti da verificare.",
      screenCaption: "Un altro budget su iPhone",
      webScreenCaption: "Un altro budget, su computer e su iPhone",
      webPhoneCaption: "Un altro budget nell’app web",
      webScreenAlt:
        "Pulpe in francese, nel browser. A dicembre restano 8’760.49 CHF da spendere e tre movimenti previsti su quindici sono verificati.",
      steps: [
        {
          title: "Crea il tuo mese tipo",
          description:
            "Salva stipendio, affitto e bollette in un modello. Puoi riutilizzarlo ogni mese.",
        },
        {
          title: "Prepara i mesi più cari",
          description:
            "Aggiungi le spese occasionali, come le imposte a luglio. Per la tua prossima auto, fissa un obiettivo di risparmio.",
        },
        {
          title: "Vedi quanto ti resta da spendere",
          description:
            "Registra i tuoi acquisti man mano che li fai. Quando compaiono sul conto, spuntali in Pulpe.",
        },
      ],
    },

    testimonials: {
      hint: "Scorri per leggere le altre recensioni",
      openQuote: "«",
      closeQuote: "»",
      heading: "Perché usano Pulpe.",
      items: [
        {
          lead: "Sono meno stressato. Ho una visione d’insieme, e ",
          highlight: "le spese che non vedevo arrivare",
          tail: ", adesso le vedo arrivare.",
          name: "Ismaël S.",
          since: "Utente da novembre 2025",
        },
        {
          lead: "Vedo subito ",
          highlight: "a che punto è il mio budget",
          tail: ". È comodo, chiaro e molto più semplice da seguire.",
          name: "Sylvie G.",
          since: "Utente da maggio 2026",
        },
        {
          lead: "Posso ",
          highlight: "pianificare le nostre vacanze sull’anno",
          tail: " e vedere subito se rientrano nel nostro budget. Mi tranquillizza.",
          name: "Julie D.",
          since: "Utente da dicembre 2025",
        },
      ],
    },

    platforms: {
      heading: "App",
      web: "Apri l’app web",
      android: "Android (beta)",
      assistant: "Assistenti IA",
    },

    whyFree: {
      portraitAlt: "Maxime, il creatore di Pulpe",
      eyebrow: "Una nota dal creatore",
      paragraphs: [
        "Ho creato Pulpe dopo aver passato troppo tempo a tenere aggiornati i miei fogli di calcolo. Volevo sapere che cosa una decisione avrebbe cambiato nei mesi successivi, non solo capire dove erano finiti i miei soldi.",
        "Il progetto oggi è gratis, senza pubblicità né abbonamento. Il suo codice resta pubblico perché tu possa verificare come funziona.",
      ],
      sourceLink: "Vedi il codice sorgente",
      heading: "Perché ho creato Pulpe",
      intro:
        "Mi chiamo Maxime. Volevo vedere quanto mi sarebbe rimasto nei mesi successivi senza passare così tanto tempo sui fogli di calcolo. Pulpe è gratuita, senza pubblicità né abbonamenti, e",
      publicCode: "il codice è pubblico",
      promises: [
        "I tuoi importi sono cifrati",
        "Nessun collegamento alla tua banca",
        "Esporta i tuoi budget quando vuoi",
      ],
    },

    closing: {
      heading: "Inizia dal tuo mese tipo.",
      note: "Gratis, senza pubblicità, creato in Svizzera.",
    },

    finalCta: {
      heading: "Basta un mese abituale. Pulpe prepara il resto dell’anno.",
      body: "Comincia gratis, senza collegare i tuoi conti bancari. I tuoi importi sono cifrati nel database e non sono mai rivenduti.",
      cta: "Crea il mio budget gratis",
      demoCta: "Prova la demo",
      arrowNote: "Pronto a respirare?",
    },

    stickyCta: "Crea il mio budget gratis",
  },

  support: {
    metaTitle: "Aiuto e domande frequenti",
    metaDescription:
      "Tutorial e risposte per usare Pulpe: capire modelli e budget, proteggere i propri importi e gestire il proprio account.",
    heading: "Come posso aiutarti?",
    intro:
      "Tutorial brevi per usare Pulpe, poi le risposte alle domande frequenti. Se manca la tua, scrivimi.",
    guidesHeading: "Inizia con Pulpe.",
    guideCard: {
      eyebrow: "Tutorial",
      title: "Modello o budget: che cosa devi modificare?",
      text: "Scegli il posto giusto a seconda che il tuo cambiamento riguardi un solo mese o i tuoi mesi abituali.",
    },
    assistantCard: {
      eyebrow: "Tutorial",
      title: "Collegare Pulpe a un assistente IA",
      text: "Collega ChatGPT, Claude o Claude Code al tuo budget, in sola lettura oppure con il diritto di scrivere.",
    },
    faqHeading: "Domande frequenti.",
    faq: {
      purpose: {
        question: "A che cosa serve Pulpe, concretamente?",
        answer:
          "Imposti il tuo anno una volta, poi lo correggi via via. Se sposti una spesa, dirotti del risparmio o rimandi un progetto, vedi che cosa cambia sui mesi successivi senza ricominciare da zero.",
      },
      excel: {
        question: "Perché Pulpe invece di Excel?",
        answer:
          "Excel fa il suo lavoro, ma le formule diventano fragili appena sposti una riga. E su cellulare è scomodo. Pulpe mantiene la visione d’insieme e ricalcola il resto quando correggi il budget.",
      },
      bank: {
        question: "Perché Pulpe non si collega alla mia banca?",
        answer:
          "Mi sarebbe piaciuto offrire una sincronizzazione bancaria. Per farlo bene in Svizzera e in Francia servono fornitori esterni e vincoli normativi. Per un progetto che sviluppo da solo, la sera dopo il lavoro, il costo è troppo alto. Quindi, per ora, l’inserimento resta manuale.",
      },
      trust: {
        question: "Perché affidare le mie cifre a Pulpe?",
        answerBefore:
          "I tuoi importi non sono mai conservati in chiaro. Sono cifrati nel database con AES-256-GCM. Vengono decifrati lato server durante le tue richieste autenticate grazie a due chiavi conservate separatamente, una delle quali derivata dal tuo codice PIN. Una fuga del solo database non basta quindi a leggerli. I tuoi importi e le tue etichette finanziarie non sono né ceduti a fini pubblicitari né rivenduti. Il ",
        answerLink: "codice sorgente è pubblico",
        answerAfter:
          ", puoi verificare come funziona invece di credermi sulla parola.",
      },
      demo: {
        question: "Posso provarlo senza creare un account?",
        answerBefore: "Sì. La ",
        answerLink: "modalità demo",
        answerAfter:
          " ti lascia usare Pulpe senza account e senza inserire le tue cifre.",
      },
      free: {
        question: "È davvero gratis?",
        answerBefore:
          "Sì. Pulpe è gratis, senza pubblicità né abbonamento. È un progetto di una sola persona e il suo ",
        answerLink: "codice sorgente è pubblico",
        answerAfter: ".",
      },
      countries: {
        question: "Funziona in Svizzera e in Francia?",
        answer:
          "Sì. Pulpe funziona con i franchi svizzeri e gli euro, sul web e su iPhone.",
      },
      sync: {
        question: "Come ritrovo i miei budget tra il web e l’iPhone?",
        answer:
          "Accedi con lo stesso account su entrambi. I tuoi budget e le tue modifiche sono sincronizzati automaticamente.",
      },
      deletion: {
        question: "Come cancello il mio account e i miei dati?",
        answerBefore: "Puoi chiedere la cancellazione dalle ",
        answerLink: "impostazioni",
        answerAfter:
          ". L’account e i tuoi dati sono allora programmati per essere cancellati entro tre giorni, il che ti lascia questo margine per cambiare idea. Passato quel termine, sono rimossi dai sistemi attivi. Delle copie possono restare temporaneamente nei backup tecnici, poi scadono secondo la politica di conservazione del fornitore di hosting.",
      },
    },
    contactHeading: "La tua domanda non c’è?",
    contactText:
      "Scrivimi direttamente. Sviluppo Pulpe da solo e rispondo di persona.",
    contactGithub: "Bug o suggerimento su GitHub",
  },

  guide: {
    metaTitle: "Modello o budget: che cosa devi modificare?",
    metaDescription:
      "Capire la differenza tra un modello e un budget mensile in Pulpe, poi sapere quale modificare su iPhone.",
    backToSupport: "Aiuto",
    eyebrow: "Modelli e budget",
    heading: "Modello o budget: che cosa devi modificare?",
    intro:
      "Il modello prepara i tuoi mesi abituali. Un budget rappresenta un mese preciso.",
    differenceHeading: "La differenza in una frase.",
    template: {
      eyebrow: "Il modello",
      title: "La tua base di partenza",
      text: "Contiene le tue entrate, spese e risparmi abituali. Serve a preparare i tuoi budget mensili senza reinserire tutto.",
    },
    budget: {
      eyebrow: "Il budget",
      title: "Un mese preciso",
      text: "Corrisponde per esempio ad agosto 2026. Puoi correggerlo per quel mese senza cambiare la tua base abituale.",
    },
    choiceHeading: "Scegli in base a quello che vuoi cambiare.",
    choices: [
      {
        intent: "Cambiare solo questo mese",
        destination: "Il budget del mese",
      },
      { intent: "Cambiare i miei mesi abituali", destination: "Il modello" },
      { intent: "Creare il mese prossimo", destination: "Un nuovo budget" },
      {
        intent: "Creare un’altra base riutilizzabile",
        destination: "Un nuovo modello",
      },
    ],
    iphoneEyebrow: "Su iPhone",
    iphoneHeading: "I due percorsi, passo dopo passo.",
    budgetSteps: {
      eyebrow: "Un solo mese",
      title: "Modificare un budget mensile",
      steps: [
        "Apri la scheda «Budget».",
        "Tocca + per creare il budget del mese prossimo, oppure apri un mese esistente.",
        "Nel budget, tocca + per aggiungere una previsione.",
        "Tocca una previsione esistente per modificarla o eliminarla.",
      ],
    },
    modelSteps: {
      eyebrow: "I tuoi mesi abituali",
      title: "Modificare il modello",
      steps: [
        "Apri la scheda «Modelli».",
        "Tocca + per creare una nuova base, oppure apri un modello esistente.",
        "Tocca una previsione esistente per modificarla.",
        "Scegli «Applica» per riportare la modifica sui budget in corso e futuri.",
      ],
    },
    protectedTitle: "Le tue correzioni restano protette",
    protectedParagraphs: [
      "Quando scegli «Applica», Pulpe aggiorna i budget in corso e futuri. Una previsione già modificata a mano dentro un budget non viene sostituita.",
      "Su iPhone puoi creare un modello e modificarne le previsioni. Per aggiungere o eliminare una previsione in un modello già creato, usa per ora la versione web.",
    ],
    contactHeading: "Ancora bloccato?",
    contactText:
      "Scrivimi indicando la schermata in cui ti trovi. Ti risponderò direttamente.",
  },

  assistant: {
    promo: {
      status: "Connessione in preparazione",
      heading: "Il tuo budget, nella conversazione.",
      intro:
        "Con ChatGPT o Claude, fai una domanda sul tuo mese, ritrova una spesa o chiedi all’assistente di registrarla in Pulpe.",
      cta: "Scopri la connessione",
    },
    dataSharing:
      "Scegli cosa l’assistente può leggere o modificare. I dati utilizzati gli vengono inviati e trattati dal suo fornitore. Puoi interrompere l’accesso in qualsiasi momento.",
    metaTitle: "Collegare Pulpe a un assistente IA",
    metaDescription:
      "Collegare Pulpe a ChatGPT, Claude o Claude Code: che cosa sa fare l’assistente, come autorizzarlo e dove tagliare l’accesso.",
    backToSupport: "Aiuto",
    eyebrow: "Assistenti IA",
    heading: "Parlare del tuo budget dal tuo assistente",
    intro:
      "La connessione pubblica è in preparazione. Permetterà di ritrovare i tuoi importi e registrare una spesa da ChatGPT o Claude. Ecco come funziona e i passaggi previsti.",
    abilitiesHeading: "Che cosa sa fare il tuo assistente.",
    abilities: [
      "Dirti quanto ti resta da spendere questo mese, e da dove viene la cifra.",
      "Leggere le tue previsioni, i tuoi movimenti e i tuoi obiettivi di risparmio.",
      "Registrare una spesa, un’entrata o un risparmio, poi spuntarlo.",
      "Distribuire una spesa grossa su più mesi.",
      "Creare il budget di un mese a partire da uno dei tuoi modelli.",
    ],
    sourceTitle: "Le cifre restano quelle di Pulpe",
    sourceText:
      "Pulpe fornisce i dati del tuo budget all’assistente. Le sue spiegazioni possono contenere errori: in caso di dubbio, verifica in Pulpe.",
    modeHeading: "Decidi che cosa ha il diritto di fare.",
    modeIntro:
      "Scegli nel momento in cui autorizzi il collegamento. Puoi cambiare idea dopo: taglialo, poi rifallo nell’altra modalità.",
    readMode: {
      eyebrow: "Sola lettura",
      title: "Guarda, non tocca niente",
      text: "Risponde alle tue domande sul mese in corso e sul tuo anno. Nei tuoi budget non si muove nulla, anche se glielo chiedi.",
    },
    writeMode: {
      eyebrow: "Lettura e scrittura",
      title: "Registra al posto tuo",
      text: "Può aggiungere una spesa, spuntarla o creare il budget del prossimo mese. Verifica le azioni richieste; le conferme dipendono anche dalle impostazioni del tuo assistente.",
    },
    connectEyebrow: "Il collegamento",
    connectHeading: "Collega Pulpe, una volta sola.",
    addressLabel: "L’indirizzo da incollare, lo stesso ovunque",
    availabilityNote:
      "Claude supporta le connessioni remote sul web, sul computer e sul telefono. ChatGPT si configura dal web. Le possibilità variano secondo l’assistente, il tuo account e l’app utilizzata. Pulpe non è ancora pubblicato nei loro cataloghi.",
    clients: [
      {
        name: "ChatGPT",
        steps: [
          "Su ChatGPT web, apri Plugin, fai clic su Aggiungi, poi aggiungi un server MCP personalizzato.",
          "Chiamalo Pulpe, incolla l’indirizzo qui sopra, lascia OAuth e crea il plugin.",
          "Fai clic su Connetti Pulpe, autorizza l’accesso in Pulpe, poi seleziona Pulpe nella conversazione.",
        ],
      },
      {
        name: "Claude",
        steps: [
          "In Claude, apri Personalizza > Connettori.",
          "Aggiungi un connettore personalizzato con l’indirizzo qui sopra.",
          "Collegalo a Pulpe e attivalo nella conversazione.",
        ],
      },
      {
        name: "Claude Code",
        steps: [
          "Esegui il comando qui sotto nel terminale.",
          "In Claude Code, apri /mcp e avvia la connessione a Pulpe.",
          "Autorizza l’accesso nel browser, poi torna al terminale.",
        ],
      },
    ],
    commandLabel: "Nel terminale",
    consentTitle: "Che cosa vedi al momento di autorizzare",
    consentSteps: [
      "Accedi al tuo account Pulpe, come sul web.",
      "Inserisci il tuo codice, quello che sblocca i tuoi importi.",
      "Scegli sola lettura oppure lettura e scrittura, poi confermi.",
    ],
    revokeHeading: "Taglia l’accesso quando vuoi.",
    revokeText:
      "Interrompere l’accesso blocca le letture e le modifiche future. Un’azione già in corso può terminare. I dati già inviati non vengono cancellati.",
    revokeSteps: [
      "Apri Pulpe, poi le impostazioni.",
      "Vai alla lista dei tuoi collegamenti.",
      "Taglia quello che non vuoi più.",
    ],
    revokeNote:
      "Cambiare il tuo codice o recuperare la tua cassaforte taglia anche tutti i collegamenti in un colpo solo. È voluto: i tuoi assistenti non hanno più con che cosa aprire i tuoi importi, e li ricolleghi quando vuoi.",
    contactHeading: "Il collegamento si blocca?",
    contactText:
      "Scrivimi indicando l’assistente e la schermata in cui ti blocchi. Sviluppo Pulpe da solo e rispondo io stesso.",
  },

  changelog: {
    metaTitle: "Novità",
    metaDescription:
      "Tutte le novità e le correzioni di Pulpe. Segui gli aggiornamenti dell’app web, iOS e Android.",
    heading: "Novità",
    intro: "Gli ultimi aggiornamenti di Pulpe.",
    sections: {
      features: "Novità",
      fixes: "Correzioni",
      technical: "Tecnico",
    },
    githubRelease: "GitHub Release",
    frenchArchive: "Consulta l’archivio completo in francese",
  },

  androidBeta: {
    metaTitle: "Prova Pulpe su Android",
    metaDescription:
      "Partecipa al test dell’app Pulpe per Android in due passaggi. Gratis, due minuti, e puoi uscire quando vuoi.",
    heading: "Prova Pulpe su Android prima di tutti.",
    intro:
      "L’app è pronta. Prima di pubblicarla, Google mi chiede di farla testare. Due passaggi, due minuti, ed è fatta.",
    promises: [
      "Gratis, senza pubblicità",
      "Due minuti",
      "Esci quando vuoi",
      "Nessun dato venduto",
    ],
    desktopNote:
      "Entrambi i passaggi si fanno sul tuo telefono Android. Apri pulpe.app/android da lì.",
    inApp: {
      title: "Apri questa pagina in Chrome",
      text: "Il browser di Instagram o di Facebook non è collegato al tuo account Google, e il test ne ha bisogno.",
      openChrome: "Apri in Chrome",
      copyLink: "Copia il link",
      copied: "Link copiato",
      manual:
        "Altrimenti tocca ⋮ in alto a destra, poi «Apri in Chrome» o «Apri nel browser».",
    },
    stepsHeading: "Due passaggi, due pulsanti.",
    join: {
      title: "Entra nel gruppo dei tester",
      text: "Accedi al tuo account Google se richiesto, poi tocca «Iscriviti al gruppo». È questo che ti apre l’accesso al test.",
      cta: "Entra nel gruppo",
      mockAlt:
        "Anteprima della pagina del gruppo su Google Groups, con il pulsante «Iscriviti al gruppo».",
      mockButton: "Iscriviti al gruppo",
    },
    install: {
      title: "Accetta il test e installa l’app",
      text: "Tocca «Diventa un tester», poi installa Pulpe dal Play Store come qualsiasi altra app.",
      cta: "Diventa un tester",
      storeCta: "Installa dal Play Store",
      mockAlt:
        "Anteprima della pagina del test su Google Play, con il pulsante «Diventa un tester».",
      mockButton: "Diventa un tester",
    },
    sameAccount:
      "Usa lo stesso account Google in entrambi i passaggi e sul Play Store.",
    whyHeading: "Perché te lo chiedo",
    whyParagraphs: [
      "Mi chiamo Maxime e sviluppo Pulpe da solo, in Svizzera.",
      "Per pubblicare una nuova app, Google richiede che un gruppo di tester la usi per due settimane. Il tuo aiuto è ciò che porterà Pulpe sul Play Store per tutti.",
      "In cambio hai l’app prima dell’uscita e una linea diretta con me. Leggo ogni riscontro che mi mandi.",
    ],
    portraitAlt: "Maxime, creatore di Pulpe",
    signature: "Maxime, creatore di Pulpe",
    faqHeading: "Se qualcosa non va",
    faq: {
      joinButton: {
        question: "Non vedo il pulsante «Iscriviti al gruppo»",
        answer:
          "Il pulsante compare solo dopo l’accesso al tuo account Google. Se sei in Instagram o Facebook, apri prima la pagina in Chrome. E se la pagina dice che fai già parte del gruppo, passa direttamente al passaggio 2.",
      },
      install: {
        question: "Non si installa",
        answer:
          "Dopo il passaggio 1, Google può metterci qualche minuto ad aprirti l’accesso. Aspetta un po’, poi riapri il link del passaggio 2. Controlla anche che il Play Store usi lo stesso account Google del gruppo.",
      },
      leave: {
        question: "Come esco dal test?",
        answer:
          "Riapri il link del passaggio 2 e tocca «Abbandona il programma». Poi puoi disinstallare l’app e lasciare il gruppo dalla sua pagina. Nient’altro da fare.",
      },
    },
    contactText: "Ancora bloccato? Scrivimi, rispondo io:",
  },

  notFound: {
    title: "Questa pagina non esiste",
    text: "L’app Pulpe ha traslocato. Puoi raggiungerla direttamente sul suo nuovo dominio.",
    appCta: "Vai all’app",
    homeCta: "Torna alla pagina iniziale",
  },

  language: {
    switcherLabel: "Lingua",
  },
};

export default it;
