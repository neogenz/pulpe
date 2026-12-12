// Catalogue source. Les trois autres langues sont typées contre celui-ci.
//
// Ce fichier porte deux espaces invisibles, reprises telles quelles du markup
// d’origine : une insécable fine U+202F devant les `?` des questions de la page
// support, et une insécable pleine U+00A0 dans les titres qui portaient un
// `&nbsp;`. Elles ne se voient pas dans un diff, donc un test les compte.
// Aucune des trois autres langues n’en met.

interface Testimonial {
  lead: string;
  highlight: string;
  tail: string;
  name: string;
  since: string;
}

const testimonials: Testimonial[] = [
  {
    lead: "Les dépenses que je ne voyais pas venir, ",
    highlight: "je les vois arriver maintenant",
    tail: ".",
    name: "Ismaël S.",
    since: "depuis novembre 2025",
  },
  {
    lead: "Je vois tout de suite ",
    highlight: "où en est mon budget",
    tail: ". C’est pratique, clair et beaucoup plus simple à suivre.",
    name: "Sylvie G.",
    since: "depuis mai 2026",
  },
  {
    lead: "Je peux ",
    highlight: "prévoir nos vacances sur l’année",
    tail: " et voir tout de suite si ça rentre dans notre budget. Ça me rassure.",
    name: "Julie D.",
    since: "depuis décembre 2025",
  },
];

// Remplace l’inscription web sur iPhone : le bouton dit où il mène. Une
// seule chaîne pour l’en-tête et les sections, qui la lisent chacun dans leur
// tranche.
const appStoreCta = "Télécharger sur l’App Store";

const fr = {
  site: {
    titleDefault: "Pulpe : app de budget gratuite | Vois combien il te restera",
    titleTemplate: "%s | Pulpe",
    description:
      "App de budget gratuite, sans abonnement ni pub. Planifie revenus, dépenses et épargne : Pulpe te montre combien il te restera chaque mois, sans connexion bancaire.",
    socialImageAlt:
      "Pulpe projette ton budget sur l’année et montre combien il te restera",
    // Repris dans les deux nœuds du graphe JSON-LD.
    graphDescription:
      "Pulpe est une app de budget annuel créée en Suisse, gratuite, sans abonnement, sans publicité et sans connexion bancaire. Elle est open source, sous licence AGPL-3.0.",
    featureList: [
      "Planification annuelle",
      "Disponible à dépenser chaque mois",
      "Sans connexion bancaire",
      "Gratuit, sans abonnement ni publicité",
      "Francs suisses et euros",
      "Open source (licence AGPL-3.0)",
    ],
    // Les lignes propres à la carte sociale, plus courtes que celles de la
    // page : à 1200×630 une phrase de plus déborde du cadre.
    socialCard: {
      // Le surligneur porte la fin de la promesse, jamais la phrase entière.
      headlineLead: "Tu sais des mois à l’avance ",
      headlineHighlight: "combien il te restera.",
      subhead:
        "Impôts, vacances, gros achats : chaque dépense est déjà prévue dans son mois.",
      badge: "Gratuit · Sans connexion bancaire",
    },
  },

  common: {
    skipToContent: "Aller au contenu",
    appStoreCta,
  },

  header: {
    login: "Se connecter",
    navAriaLabel: "Navigation principale",
    mobileNavAriaLabel: "Navigation mobile",
    menuLabel: "Menu",
    homeAriaLabel: "Pulpe, accueil",
    cta: "Créer mon budget",
    appStoreCta,
    nav: {
      howItWorks: "Comment ça marche",
      platforms: "Applications",
      support: "Aide",
      whyFree: "Qui a créé Pulpe ?",
    },
  },

  footer: {
    tagline: "Le budget tourné vers les mois qui viennent. Créé en Suisse.",
    navAriaLabel: "Liens utiles",
    groups: {
      discover: "Découvrir",
      help: "Aide",
      legal: "Légal",
    },
    links: {
      source: "Code source",
      terms: "Conditions",
      privacy: "Confidentialité",
      changelog: "Nouveautés",
      support: "FAQ et tutoriels",
      contact: "Contact",
    },
  },

  home: {
    hero: {
      headline: "Tes grosses dépenses, tu les vois venir.",
      subhead:
        "Prépare ton budget sur l’année et vois ce qui te reste à dépenser chaque mois.",
      cta: "Créer mon budget gratuitement",
      ctaShort: "Créer mon budget",
      appStoreCtaShort: "Télécharger l’app",
      reassurance: "Gratuit, sans pub · Sans connexion à ta banque",
      demoCta: "Essayer sans compte",
      sceneAlt:
        "Un chemin de montagne mène au pied du Cervin, éclairé par la lumière du soir.",
      trailStart: "D’habitude, il reste",
      trailStartShort: "Reste habituel",
      trailLeftShort: "Reste",
    },

    yearBoard: {
      title: "Ton année",
      income: "Revenu",
      recurring: "Mensuel",
      saving: "Épargne",
      usual: "Disponible habituel",
      upcoming: "à venir",
      left: "Il te restera",
      oneOffs: {
        tax: "Impôts",
        holidays: "Vacances",
        christmas: "Noël",
      },
    },

    howItWorks: {
      heading: "Ton budget en trois étapes.",
      screenAlt:
        "En décembre, il reste 1’289.50 CHF à dépenser et cinq opérations à pointer.",
      screenCaption: "Un autre budget sur iPhone",
      webScreenCaption: "Un autre budget, sur ordinateur et sur iPhone",
      webPhoneCaption: "Un autre budget dans l’app web",
      webScreenAlt:
        "Pulpe dans le navigateur. En décembre, il reste 8’760.49 CHF à dépenser et trois prévisions sur quinze sont pointées.",
      steps: [
        {
          title: "Crée ton mois type",
          description:
            "Note ton salaire, ton loyer et tes factures dans un modèle. Réutilise-le chaque mois.",
        },
        {
          title: "Prévois les grosses dépenses",
          description:
            "Ajoute une dépense ponctuelle, comme les impôts en juillet. Fixe un objectif d’épargne pour ta prochaine voiture.",
        },
        {
          title: "Vois ce qui te reste à dépenser",
          description:
            "Note tes achats au fil du mois. Pointe-les pour confirmer qu’ils sont passés sur ton compte.",
        },
      ],
    },

    testimonials: {
      hint: "Glisse pour lire les autres avis",
      openQuote: "« ",
      closeQuote: " »",
      heading: "Pourquoi ils utilisent Pulpe.",
      items: testimonials,
    },

    platforms: {
      heading: "Applications",
      web: "Ouvrir l’app web",
      android: "Android (bêta)",
      assistant: "Assistants IA",
    },

    whyFree: {
      portraitAlt: "Maxime, créateur de Pulpe",
      eyebrow: "Une note du créateur",
      paragraphs: [
        "J’ai créé Pulpe après avoir passé trop de temps à tenir mes tableurs à jour. Je voulais savoir ce qu’une décision changerait dans les mois suivants, pas seulement comprendre où mon argent était parti.",
        "Le projet est gratuit aujourd’hui, sans publicité ni abonnement. Son code reste public pour que tu puisses vérifier son fonctionnement.",
      ],
      sourceLink: "Voir le code source",
      heading: "Pourquoi j’ai créé Pulpe",
      intro:
        "Je m’appelle Maxime. Je voulais voir ce qui me resterait les mois suivants sans passer autant de temps sur mes tableurs. L’app est gratuite, sans pub ni abonnement, et",
      publicCode: "le code est public",
      promises: [
        "Tes montants sont chiffrés",
        "Aucun lien avec ta banque",
        "Tu exportes ton budget quand tu veux",
      ],
    },

    closing: {
      heading: "Commence par ton mois type.",
      note: "Gratuit, sans pub, créé en Suisse.",
    },

    finalCta: {
      heading: "Un mois habituel suffit. Pulpe prépare le reste de l’année.",
      body: "Commence gratuitement, sans connecter tes comptes bancaires. Tes montants sont protégés et ne sont jamais revendus.",
      cta: "Créer mon budget gratuitement",
      demoCta: "Essayer la démo",
      arrowNote: "Prêt à respirer ?",
    },

    stickyCta: "Créer mon budget gratuitement",
  },

  support: {
    metaTitle: "Aide et questions fréquentes",
    metaDescription:
      "Tutoriels et réponses pour utiliser Pulpe : comprendre les modèles et budgets, protéger ses montants et gérer son compte.",
    heading: "Comment puis-je t’aider ?",
    intro:
      "Des tutoriels courts pour utiliser Pulpe, puis les réponses aux questions fréquentes. Si la tienne manque, écris-moi.",
    guidesHeading: "Bien démarrer avec Pulpe.",
    guideCard: {
      eyebrow: "Tutoriel",
      title: "Modèle ou budget : que faut-il modifier ?",
      text: "Choisis le bon endroit selon que ton changement concerne un seul mois ou tes mois habituels.",
    },
    assistantCard: {
      eyebrow: "Tutoriel",
      title: "Connecter Pulpe à un assistant IA",
      text: "Branche ChatGPT, Claude ou Claude Code sur ton budget, en lecture seule ou avec le droit d’écrire.",
    },
    faqHeading: "Questions fréquentes.",
    // `plainAnswer` n’est plus écrit à la main : il est dérivé du texte
    // ci-dessous pour le JSON-LD, donc les deux ne peuvent plus diverger.
    faq: {
      purpose: {
        question: "À quoi sert Pulpe, concrètement ?",
        answer:
          "Tu poses ton année une fois, puis tu ajustes au fur et à mesure. Si tu déplaces une dépense, rediriges de l’épargne ou décales un projet, tu vois ce que ça change sur les mois suivants sans repartir de zéro.",
      },
      excel: {
        question: "Pourquoi Pulpe plutôt qu’Excel ?",
        answer:
          "Excel fait le job, mais les formules deviennent vite fragiles dès que tu bouges une ligne. Et sur mobile, c’est pénible. Pulpe garde la vue d’ensemble et recalcule la suite quand tu ajustes ton budget.",
      },
      bank: {
        question: "Pourquoi Pulpe ne se connecte pas à ma banque ?",
        answer:
          "J’aurais aimé proposer une synchronisation bancaire. Pour le faire correctement en Suisse et en France, il faut passer par des prestataires externes et gérer des contraintes réglementaires. Pour un projet que je développe seul, le soir après le boulot, le coût est trop élevé. Donc, pour l’instant, la saisie reste manuelle.",
      },
      trust: {
        question: "Pourquoi confier mes chiffres à Pulpe ?",
        answerBefore:
          "Tes montants ne sont jamais stockés en clair. Ils sont chiffrés en base avec AES-256-GCM. Ils sont déchiffrés côté serveur pendant tes requêtes authentifiées grâce à deux clés conservées séparément, dont une dérivée de ton code PIN. Une fuite de la base seule ne suffit donc pas à les lire. Tes montants et libellés financiers ne sont ni transmis à des fins publicitaires ni revendus. Le ",
        answerLink: "code source est public",
        answerAfter:
          ", tu peux vérifier son fonctionnement au lieu de me croire sur parole.",
      },
      demo: {
        question: "Est-ce que je peux essayer sans créer de compte ?",
        answerBefore: "Oui. Le ",
        answerLink: "mode démo",
        answerAfter:
          " te laisse utiliser Pulpe sans compte et sans saisir tes propres chiffres.",
      },
      free: {
        question: "C’est vraiment gratuit ?",
        answerBefore:
          "Oui. Pulpe est gratuit, sans publicité ni abonnement. C’est un projet solo et son ",
        answerLink: "code source est public",
        answerAfter: ".",
      },
      countries: {
        question: "Ça marche en Suisse et en France ?",
        answer:
          "Oui. Pulpe fonctionne avec les francs suisses et les euros, sur le web et sur iPhone.",
      },
      sync: {
        question: "Comment retrouver mes budgets entre le web et l’iPhone ?",
        answer:
          "Connecte-toi au même compte sur les deux. Tes budgets et tes modifications sont synchronisés automatiquement.",
      },
      deletion: {
        question: "Comment supprimer mon compte et mes données ?",
        answerBefore: "Tu peux demander la suppression depuis les ",
        answerLink: "paramètres",
        answerAfter:
          ". Le compte et tes données sont alors programmés pour être supprimés dans trois jours, ce qui te laisse ce délai pour changer d’avis. Passé ce délai, ils sont supprimés des systèmes actifs. Des copies peuvent subsister temporairement dans les sauvegardes techniques, puis expirent selon la politique de rétention du fournisseur d’hébergement.",
      },
    },
    contactHeading: "Ta question n’est pas là ?",
    contactText:
      "Écris-moi directement. Je développe Pulpe seul et je réponds moi-même.",
    contactGithub: "Bug ou suggestion sur GitHub",
  },

  guide: {
    metaTitle: "Modèle ou budget : que faut-il modifier ?",
    metaDescription:
      "Comprendre la différence entre un modèle et un budget mensuel dans Pulpe, puis savoir lequel modifier sur iPhone.",
    backToSupport: "Aide",
    eyebrow: "Modèles et budgets",
    heading: "Modèle ou budget : que faut-il modifier ?",
    intro:
      "Le modèle prépare tes mois habituels. Un budget représente un mois précis.",
    differenceHeading: "La différence en une phrase.",
    template: {
      eyebrow: "Le modèle",
      title: "Ta base de départ",
      text: "Il contient tes revenus, dépenses et épargnes habituels. Il sert à préparer tes budgets mensuels sans tout ressaisir.",
    },
    budget: {
      eyebrow: "Le budget",
      title: "Un mois précis",
      text: "Il correspond par exemple à août 2026. Tu peux l’ajuster pour ce mois sans changer ta base habituelle.",
    },
    choiceHeading: "Choisis selon ce que tu veux changer.",
    choices: [
      {
        intent: "Changer uniquement ce mois-ci",
        destination: "Le budget du mois",
      },
      { intent: "Changer mes mois habituels", destination: "Le modèle" },
      { intent: "Créer le prochain mois", destination: "Un nouveau budget" },
      {
        intent: "Créer une autre base réutilisable",
        destination: "Un nouveau modèle",
      },
    ],
    iphoneEyebrow: "Sur iPhone",
    iphoneHeading: "Les deux parcours, étape par étape.",
    budgetSteps: {
      eyebrow: "Un seul mois",
      title: "Modifier un budget mensuel",
      steps: [
        "Ouvre l’onglet « Budgets ».",
        "Touche + pour créer le budget du prochain mois, ou ouvre un mois existant.",
        "Dans le budget, touche + pour ajouter une prévision.",
        "Touche une prévision existante pour la modifier ou la supprimer.",
      ],
    },
    modelSteps: {
      eyebrow: "Tes mois habituels",
      title: "Modifier le modèle",
      steps: [
        "Ouvre l’onglet « Modèles ».",
        "Touche + pour créer une nouvelle base, ou ouvre un modèle existant.",
        "Touche une prévision existante pour la modifier.",
        "Choisis « Appliquer » pour reporter la modification sur les budgets en cours et futurs.",
      ],
    },
    protectedTitle: "Tes ajustements restent protégés",
    protectedParagraphs: [
      "Quand tu choisis « Appliquer », Pulpe met à jour les budgets en cours et futurs. Une prévision déjà modifiée manuellement dans un budget n’est pas remplacée.",
      "Sur iPhone, tu peux créer un modèle et modifier ses prévisions. Pour ajouter ou supprimer une prévision dans un modèle déjà créé, utilise actuellement la version web.",
    ],
    contactHeading: "Toujours bloqué ?",
    contactText:
      "Écris-moi en précisant l’écran où tu te trouves. Je te répondrai directement.",
  },

  assistant: {
    promo: {
      status: "Connexion en préparation",
      heading: "Ton budget, dans la conversation.",
      intro:
        "Avec ChatGPT ou Claude, pose une question sur ton mois, retrouve une dépense ou demande à l’assistant de la noter dans Pulpe.",
      cta: "Découvrir la connexion",
    },
    dataSharing:
      "Tu choisis ce que l’assistant peut consulter ou modifier. Les données utilisées lui sont envoyées et sont traitées par son fournisseur. Tu peux couper l’accès à tout moment.",
    metaTitle: "Connecter Pulpe à un assistant IA",
    metaDescription:
      "Brancher Pulpe sur ChatGPT, Claude ou Claude Code : ce que l’assistant sait faire, comment l’autoriser, et où couper l’accès.",
    backToSupport: "Aide",
    eyebrow: "Assistants IA",
    heading: "Parler de ton budget à ton assistant",
    intro:
      "La connexion publique est en préparation. Elle permettra de retrouver tes chiffres et de noter une dépense depuis ChatGPT ou Claude. Voici le fonctionnement et les étapes prévues.",
    abilitiesHeading: "Ce que ton assistant sait faire.",
    abilities: [
      "Te dire ce qu’il te reste à dépenser ce mois-ci, et d’où vient le chiffre.",
      "Lire tes prévisions, tes mouvements et tes objectifs d’épargne.",
      "Noter une dépense, un revenu ou une épargne, puis la pointer.",
      "Étaler une grosse dépense sur plusieurs mois.",
      "Créer le budget d’un mois à partir d’un de tes modèles.",
    ],
    sourceTitle: "Les chiffres restent ceux de Pulpe",
    sourceText:
      "Pulpe fournit les chiffres de ton budget à l’assistant. Ses explications peuvent contenir des erreurs : vérifie dans Pulpe en cas de doute.",
    modeHeading: "Décide ce qu’il a le droit de faire.",
    modeIntro:
      "Tu choisis au moment d’autoriser la connexion. Tu peux changer d’avis ensuite : coupe-la, puis rebranche-la dans l’autre mode.",
    readMode: {
      eyebrow: "Lecture seule",
      title: "Il regarde, il ne touche à rien",
      text: "Il répond à tes questions sur le mois en cours et sur ton année. Rien ne bouge dans tes budgets, même si tu le lui demandes.",
    },
    writeMode: {
      eyebrow: "Lecture et écriture",
      title: "Il note à ta place",
      text: "Il peut ajouter une dépense, la pointer ou créer le budget du mois prochain. Vérifie les actions demandées ; les confirmations dépendent aussi des réglages de ton assistant.",
    },
    connectEyebrow: "Le branchement",
    connectHeading: "Brancher Pulpe, une seule fois.",
    addressLabel: "L’adresse à coller, la même partout",
    availabilityNote:
      "Claude propose les connexions distantes sur le web, sur ordinateur et sur mobile. Pour ChatGPT, l’ajout se fait sur le web. Les possibilités varient selon l’assistant, ton compte et l’application utilisée. Pulpe n’est pas encore publié dans leurs catalogues.",
    clients: [
      {
        name: "ChatGPT",
        steps: [
          "Sur ChatGPT web, ouvre Plugins, clique sur Ajouter, puis ajoute un serveur MCP personnalisé.",
          "Nomme-le Pulpe, colle l’adresse ci-dessus et garde OAuth, puis crée le plugin.",
          "Clique sur Connecter Pulpe, autorise l’accès dans Pulpe, puis sélectionne Pulpe dans ta conversation.",
        ],
      },
      {
        name: "Claude",
        steps: [
          "Dans Claude, ouvre Personnaliser > Connecteurs.",
          "Ajoute un connecteur personnalisé avec l’adresse ci-dessus.",
          "Connecte-le à Pulpe, puis active-le dans ta conversation.",
        ],
      },
      {
        name: "Claude Code",
        steps: [
          "Lance la commande ci-dessous dans ton terminal.",
          "Dans Claude Code, ouvre /mcp et lance la connexion à Pulpe.",
          "Autorise l’accès dans le navigateur, puis reviens au terminal.",
        ],
      },
    ],
    commandLabel: "Dans le terminal",
    consentTitle: "Ce que tu vois au moment d’autoriser",
    consentSteps: [
      "Tu te connectes à ton compte Pulpe, comme sur le web.",
      "Tu saisis ton code, celui qui déverrouille tes montants.",
      "Tu choisis lecture seule ou lecture et écriture, puis tu valides.",
    ],
    revokeHeading: "Couper l’accès quand tu veux.",
    revokeText:
      "Couper l’accès bloque les prochaines lectures et modifications. Une action déjà en cours peut se terminer. Les données déjà envoyées ne sont pas effacées.",
    revokeSteps: [
      "Ouvre Pulpe, puis les paramètres.",
      "Va dans la liste de tes connexions.",
      "Coupe celle dont tu ne veux plus.",
    ],
    revokeNote:
      "Changer ton code ou récupérer ton coffre coupe aussi toutes les connexions d’un coup. C’est volontaire : tes assistants n’ont alors plus de quoi ouvrir tes montants, et tu les rebranches quand tu veux.",
    contactHeading: "Ça coince au branchement ?",
    contactText:
      "Écris-moi en précisant l’assistant et l’écran où tu bloques. Je développe Pulpe seul et je réponds moi-même.",
  },

  changelog: {
    metaTitle: "Nouveautés",
    metaDescription:
      "Toutes les nouveautés et corrections de Pulpe. Suivez les mises à jour de l’app web, iOS et Android.",
    heading: "Nouveautés",
    intro: "Les dernières mises à jour de Pulpe.",
    // Le corps des notes de version reste en français dans les quatre langues :
    // `data/releases.json` est lu verbatim par un test de parité du backend.
    sections: {
      features: "Nouveautés",
      fixes: "Corrections",
      technical: "Technique",
    },
    githubRelease: "GitHub Release",
    frenchArchive: "Voir l’archive complète en français",
  },

  androidBeta: {
    metaTitle: "Tester Pulpe sur Android",
    metaDescription:
      "Rejoins le test de l’app Pulpe pour Android en deux étapes. Gratuit, deux minutes, et tu le quittes quand tu veux.",
    heading: "Essaie Pulpe sur Android avant tout le monde.",
    intro:
      "L’app est prête. Avant de la publier, Google me demande de la faire tester. Deux étapes, deux minutes, et c’est fait.",
    promises: [
      "Gratuit, sans pub",
      "Deux minutes",
      "Tu quittes quand tu veux",
      "Aucune donnée vendue",
    ],
    desktopNote:
      "Ces deux étapes se font sur ton téléphone Android. Ouvre pulpe.app/android depuis celui-ci.",
    inApp: {
      title: "Ouvre cette page dans Chrome",
      text: "Le navigateur d’Instagram ou de Facebook n’est pas connecté à ton compte Google, et le test en a besoin.",
      openChrome: "Ouvrir dans Chrome",
      copyLink: "Copier le lien",
      copied: "Lien copié",
      manual:
        "Sinon, touche ⋮ en haut à droite, puis « Ouvrir dans Chrome » ou « Ouvrir dans le navigateur ».",
    },
    stepsHeading: "Deux étapes, deux boutons.",
    join: {
      title: "Rejoins le groupe des testeurs",
      text: "Connecte-toi à ton compte Google si on te le demande, puis touche « Rejoindre le groupe ». C’est ce qui t’ouvre l’accès au test.",
      cta: "Rejoindre le groupe",
      mockAlt:
        "Aperçu de la page du groupe sur Google Groups, avec le bouton « Rejoindre le groupe ».",
      mockButton: "Rejoindre le groupe",
    },
    install: {
      title: "Accepte le test et installe l’app",
      text: "Touche « Devenir testeur », puis installe Pulpe depuis le Play Store, comme n’importe quelle app.",
      cta: "Devenir testeur",
      storeCta: "Installer depuis le Play Store",
      mockAlt:
        "Aperçu de la page du test sur Google Play, avec le bouton « Devenir testeur ».",
      mockButton: "Devenir testeur",
    },
    sameAccount:
      "Utilise le même compte Google aux deux étapes et sur le Play Store.",
    whyHeading: "Pourquoi je te demande ça",
    whyParagraphs: [
      "Je m’appelle Maxime et je développe Pulpe seul, depuis la Suisse.",
      "Pour publier une nouvelle app, Google exige qu’un groupe de testeurs l’utilise pendant deux semaines. Ton aide, c’est ce qui fera arriver Pulpe sur le Play Store pour tout le monde.",
      "En échange, tu as l’app avant sa sortie et une ligne directe avec moi. Chaque retour que tu m’envoies, je le lis.",
    ],
    portraitAlt: "Maxime, créateur de Pulpe",
    signature: "Maxime, créateur de Pulpe",
    faqHeading: "Si ça coince",
    faq: {
      joinButton: {
        question: "Je ne vois pas le bouton « Rejoindre le groupe »",
        answer:
          "Le bouton n’apparaît qu’une fois connecté à ton compte Google. Si tu es dans Instagram ou Facebook, ouvre d’abord la page dans Chrome. Et si la page te dit que tu fais déjà partie du groupe, passe directement à l’étape 2.",
      },
      install: {
        question: "Ça ne s’installe pas",
        answer:
          "Après l’étape 1, Google peut mettre quelques minutes à t’ouvrir l’accès. Attends un peu, puis rouvre le lien de l’étape 2. Vérifie aussi que le Play Store utilise le même compte Google que le groupe.",
      },
      leave: {
        question: "Comment quitter le test ?",
        answer:
          "Rouvre le lien de l’étape 2 et touche « Quitter le programme ». Tu peux ensuite désinstaller l’app et quitter le groupe depuis sa page. Rien d’autre à faire.",
      },
    },
    contactText: "Toujours bloqué ? Écris-moi, je réponds moi-même :",
  },

  notFound: {
    title: "Cette page n’existe pas",
    text: "Le chemin demandé est inconnu. Utilise les liens ci-dessous pour retrouver une page utile.",
    appCta: "Accéder à l’app",
    homeCta: "Retour à l’accueil",
  },

  // Le libellé du sélecteur est le seul texte de langue qui suive la page ; le
  // bandeau, lui, parle celle qu’il propose et vit donc dans `lib/i18n.ts`.
  language: {
    switcherLabel: "Langue",
  },
};

export default fr;
