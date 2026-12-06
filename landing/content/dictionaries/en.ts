import type { Dictionary } from "../dictionary";

// English keeps the direct second person of the French source, with no added
// politeness formula. No narrow no-break space before `?` — that is French
// typography only. Product terms follow the arrested lexicon in `docs/I18N.md`.
const appStoreCta = "Download on the App Store";

const en: Dictionary = {
  site: {
    titleDefault: "Pulpe: free budget app | Plan your year, see what’s left",
    titleTemplate: "%s | Pulpe",
    description:
      "Free budget app with no subscription and no ads. Plan your income, expenses and savings: Pulpe shows what you’ll have left each month, with no bank connection.",
    socialImageAlt:
      "Pulpe projects your budget across the year and shows what you’ll have left",
    graphDescription:
      "Pulpe is a yearly budget app built in Switzerland: free, with no subscription, no ads and no bank connection. It is open source under the AGPL-3.0 licence.",
    featureList: [
      "Year-ahead planning",
      "Available to spend each month",
      "No bank connection",
      "Free, no subscription, no ads",
      "Swiss francs and euros",
      "Open source (AGPL-3.0 licence)",
    ],
    socialCard: {
      subhead: "Plan your year. See what you have left every month.",
      badge: "Free · No bank connection",
    },
  },

  common: {
    skipToContent: "Skip to content",
    appStoreCta,
  },

  header: {
    navAriaLabel: "Main navigation",
    mobileNavAriaLabel: "Mobile navigation",
    menuLabel: "Menu",
    homeAriaLabel: "Pulpe, home",
    cta: "Create my budget",
    appStoreCta,
    nav: {
      painPoints: "Why Pulpe",
      howItWorks: "How it works",
      platforms: "Apps",
      support: "Help",
      whyFree: "Why it’s free",
    },
  },

  footer: {
    tagline: "The budget that looks at the months ahead. Built in Switzerland.",
    navAriaLabel: "Useful links",
    groups: {
      discover: "Discover",
      help: "Help",
      legal: "Legal",
    },
    links: {
      source: "Source code",
      terms: "Terms",
      privacy: "Privacy",
      changelog: "What’s new",
      support: "FAQ and tutorials",
      contact: "Contact",
    },
  },

  home: {
    hero: {
      headlineLead: "You know months ahead ",
      headlineHighlight: "what you’ll have left.",
      subheadLead: "Plan your budget ",
      subheadEmphasis: "across the year",
      subheadTail:
        ". You see what you’ll have left each month, so you can prepare your plans with a clearer head.",
      cta: "Create my budget for free",
      reassurance: "Free · Encrypted amounts · No bank connection",
      demoCta: "Try the demo",
    },

    dashboard: {
      title: "Dashboard",
      scope: "Year view",
      available: "Available this month",
      spent: "Spent",
      outOf: "of",
      previsionsTitle: "Planned this month",
      previsions: {
        rent: "Rent",
        insurance: "Insurance",
        electricity: "Electricity",
      },
      projectionTitle: "Balance projection",
      projectionHint: "You see it coming",
    },

    yearBoard: {
      caption:
        "Preview of your year in Pulpe, with what you’ll have left each month",
      title: "Your year",
      monthsLabel: "Available per month, pick a month",
      income: "Income",
      recurring: "Monthly",
      saving: "Savings",
      usual: "Usual available",
      legendLeft: "What you’ll have left",
      legendOneOff: "Planned one-off expense",
      upcoming: "upcoming",
      left: "You’ll have left",
      oneOffs: {
        tax: "Taxes",
        holidays: "Holidays",
        purchase: "Big purchase",
      },
      notes: {
        tax: "Your taxes are already counted in the month they land.",
        holidays: "Your holidays are already planned in this month.",
        purchase: "Your big purchase is already placed in this month.",
        usual: "An ordinary month: your available amount stays the same.",
      },
    },

    painPoints: {
      heading:
        "Taxes land in July. You already know what you’ll have left in August.",
      intro:
        "A big expense lands in one month, but you feel it well beyond. With a spreadsheet, you have to recalculate what follows. A tracking app only shows it once it’s paid.",
      spreadsheet: {
        title: "With a spreadsheet, you have to keep everything up to date.",
        text: "At the slightest change you edit the rows, the months and sometimes the formulas. If your file is out of date, so is your projection.",
      },
      tracking: {
        title: "Tracking starts once the money is spent.",
        text: "A tracking app explains where your money went. It helps you less to know whether an expense planned for September still fits your budget.",
      },
      pulpe: {
        title: "With Pulpe, you know beforehand.",
        text: "You place your expenses in their month. Pulpe works out what you’ll have left, and recalculates what follows when your plans change.",
      },
    },

    solution: {
      headingLead: "Start from a typical month. ",
      headingHighlight: "Pulpe projects the rest.",
      intro:
        "You start from an ordinary month. Pulpe uses it to prepare the ones that follow. Then you drop taxes, holidays and big purchases into the months they belong to.",
    },

    howItWorks: {
      steps: {
        template: {
          title: "Fill in an ordinary month",
          description:
            "Add your income, your recurring expenses and what you want to set aside.",
          captionLead: "Your typical month: out of 3,500 ",
          captionTail:
            " of income, 1,600 of recurring expenses and 500 of savings leave 1,400 available every month",
        },
        year: {
          title: "Plan one-off expenses",
          description:
            "Add taxes, holidays and big purchases in the months when they will happen.",
          captionLead: "Your year: twelve months at 1,400 ",
          captionTail:
            " available, except July at 500 for taxes, August at 700 for holidays and December at 200 for a big purchase",
        },
        month: {
          title: "See what you’ll have left",
          description:
            "Open a month ahead to see what’s available, then adjust your budget if you need to.",
          captionLead: "July: out of 3,500 ",
          captionTail:
            " of income, 1,600 recurring, 500 of savings and 900 of taxes leave 500 available",
        },
      },
      visuals: {
        templateTitle: "Your typical month",
        yearTitle: "Your year",
        monthTitle: "July, ahead",
        income: "Income",
        recurring: "Monthly",
        saving: "Savings",
        tax: "Taxes",
        available: "Available",
        templatePayoff: "Available to spend, every month",
        monthPayoff: "You’ll have left in July",
        yearLegend: "July, taxes · August, holidays · December, big purchase",
        monthInitials: [
          "J",
          "F",
          "M",
          "A",
          "M",
          "J",
          "J",
          "A",
          "S",
          "O",
          "N",
          "D",
        ],
      },
    },

    testimonials: {
      eyebrow: "Testimonials",
      heading: "Why they use Pulpe.",
      items: [
        {
          lead: "I stress less. I have the whole picture, and ",
          highlight: "the expenses I never saw coming",
          tail: ", I see them coming now.",
          name: "Ismaël S.",
          since: "User since November 2025",
        },
        {
          lead: "I can see straight away ",
          highlight: "where my budget stands",
          tail: ". It’s handy, clear and far simpler to keep up with.",
          name: "Sylvie G.",
          since: "User since May 2026",
        },
        {
          lead: "I can ",
          highlight: "plan our holidays across the year",
          tail: " and see straight away whether they fit our budget. That reassures me.",
          name: "Julie D.",
          since: "User since December 2025",
        },
      ],
    },

    features: {
      headingLead: "When your plans change, ",
      headingHighlight: "Pulpe recalculates the rest.",
      spread: {
        title: "Spread a big expense over several months.",
        bodyEmphasis: "The total doesn’t change.",
        bodyTail:
          " You choose the months, Pulpe works out each share and shows you what’s left to set aside.",
        mockLabel: "Annual insurance",
        mockMonths: ["May", "Jun", "Jul", "Aug"],
      },
      goal: {
        title: "Keep moving towards your goal, even when a month changes.",
        body: "Set a target and a date. You see the savings that count towards it and can spread the rest over the following months.",
        mockLabel: "Holidays",
        mockDeadline: "For September",
        mockRemaining: "Rest spread",
        mockMonths: ["Aug", "Sep"],
      },
    },

    platforms: {
      heading: "Your budget goes wherever you go.",
      intro:
        "On iPhone or in your browser, you find the same year and the same figures.",
      ios: {
        badge: "Available",
        title: "Pulpe for iPhone",
        text: "A native app with notifications, widgets and Face ID, built to check and update your budget anywhere.",
        storeAriaLabel: "Download Pulpe on the App Store",
        storeBadgeAlt: "Download on the App Store",
        screenAlt:
          "Pulpe’s home screen on iPhone, with this month’s available amount and the expenses to check off.",
      },
      web: {
        title: "In your browser",
        text: "Open Pulpe in your browser, on desktop or mobile. Nothing to install.",
        cta: "Open the web app",
      },
      android: {
        title: "Android",
        badge: "Beta",
        text: "The native app is ready. I’m looking for a few people to try it before it launches.",
        cta: "Join the test",
      },
    },

    whyFree: {
      portraitAlt: "Maxime, the creator of Pulpe",
      eyebrow: "A note from the creator",
      heading: "I needed to see the months ahead.",
      paragraphs: [
        "I built Pulpe after spending far too long keeping my spreadsheets up to date. I wanted to know what a decision would change in the months that followed, not only to understand where my money had gone.",
        "The project is free today, with no ads and no subscription. Its code stays public so you can check how it works.",
      ],
      signature: "Maxime, the creator of Pulpe",
      sourceLink: "View the source code",
      guarantees: {
        encryption: {
          title: "Protected amounts",
          text: "Your amounts are not stored in the clear. They are encrypted with AES-256-GCM using two keys kept separately.",
        },
        analytics: {
          title: "Usage measurement in Europe",
          text: "The usage data that helps improve Pulpe is processed on PostHog’s European servers.",
        },
        openSource: {
          title: "Open code",
          text: "The source code is public: you can see how Pulpe works and how your amounts are protected.",
        },
      },
    },

    faq: {
      heading: "Frequently asked questions.",
      moreLead: "Your question isn’t here? ",
      moreLink: "Every answer is in the help pages.",
      items: [
        {
          question: "Is Pulpe a budget app?",
          answer:
            "Yes. That’s the category people look for. Pulpe is built to plan the year: you see what you’ll have left each month, instead of only listing what has already been spent.",
        },
        {
          question: "Why Pulpe rather than Excel?",
          answer:
            "Excel does the job, but the formulas turn fragile as soon as you move a row. And on mobile it’s painful. Pulpe keeps the whole picture and recalculates what follows when you adjust your budget.",
        },
        {
          question: "Is it really free?",
          answer:
            "Yes. Pulpe is free today, with no ads and no subscription. The project is personal and its source code is public.",
        },
        {
          question: "Do I get my data back if I stop?",
          answer:
            "Yes. You can export your budgets from the app. Your data is not locked inside Pulpe.",
        },
        {
          question: "Are my amounts protected?",
          answer:
            "Yes. Your amounts are never stored in the clear. They are encrypted in the database with AES-256-GCM. They are decrypted server-side during your authenticated requests, using two keys kept separately, one of them derived from your PIN. A leak of the database alone is therefore not enough to read them. Your financial amounts and labels are neither shared for advertising nor sold. The source code is public.",
        },
        {
          question: "Why no connection to my bank?",
          answer:
            "I would have liked to offer bank synchronisation. Doing it properly in Switzerland and France means going through external providers and handling regulatory constraints. For a project I build alone, in the evening after work, the cost is too high. So for now, entry stays manual.",
        },
        {
          question: "How long does it take to get started?",
          answer:
            "A few minutes are enough: fill in an ordinary month, add the one-off expenses you know about, then look at the projection for your year.",
        },
      ],
    },

    finalCta: {
      heading: "Prepare your year. See what you’ll have left each month.",
      body: "Start for free, without connecting your bank accounts. Your amounts are encrypted in the database, and are never sold.",
      cta: "Create my budget for free",
      demoCta: "Try the demo",
      arrowNote: "Ready to breathe?",
    },

    stickyCta: "Create my budget for free",
  },

  support: {
    metaTitle: "Help and frequently asked questions",
    metaDescription:
      "Tutorials and answers for using Pulpe: understanding templates and budgets, protecting your amounts and managing your account.",
    heading: "How can I help?",
    intro:
      "Short tutorials for using Pulpe, then answers to the most frequent questions. If yours is missing, write to me.",
    guidesHeading: "Getting started with Pulpe.",
    guideCard: {
      eyebrow: "Tutorial",
      title: "Template or budget: which one should you edit?",
      text: "Pick the right place depending on whether your change affects a single month or your ordinary months.",
    },
    assistantCard: {
      eyebrow: "Tutorial",
      title: "Connect Pulpe to an AI assistant",
      text: "Connect ChatGPT, Claude or Claude Code to your budget, read only or with the right to write.",
    },
    faqHeading: "Frequently asked questions.",
    faq: {
      purpose: {
        question: "What does Pulpe actually do?",
        answer:
          "You lay out your year once, then adjust as you go. If you move an expense, redirect some savings or push back a plan, you see what it changes in the following months without starting over.",
      },
      excel: {
        question: "Why Pulpe rather than Excel?",
        answer:
          "Excel does the job, but the formulas turn fragile as soon as you move a row. And on mobile it’s painful. Pulpe keeps the whole picture and recalculates what follows when you adjust your budget.",
      },
      bank: {
        question: "Why doesn’t Pulpe connect to my bank?",
        answer:
          "I would have liked to offer bank synchronisation. Doing it properly in Switzerland and France means going through external providers and handling regulatory constraints. For a project I build alone, in the evening after work, the cost is too high. So for now, entry stays manual.",
      },
      trust: {
        question: "Why trust Pulpe with my figures?",
        answerBefore:
          "Your amounts are never stored in the clear. They are encrypted in the database with AES-256-GCM. They are decrypted server-side during your authenticated requests, using two keys kept separately, one of them derived from your PIN. A leak of the database alone is therefore not enough to read them. Your financial amounts and labels are neither shared for advertising nor sold. The ",
        answerLink: "source code is public",
        answerAfter:
          ", so you can check how it works instead of taking my word for it.",
      },
      demo: {
        question: "Can I try it without creating an account?",
        answerBefore: "Yes. The ",
        answerLink: "demo mode",
        answerAfter:
          " lets you use Pulpe with no account and without entering your own figures.",
      },
      free: {
        question: "Is it really free?",
        answerBefore:
          "Yes. Pulpe is free, with no ads and no subscription. It’s a solo project and its ",
        answerLink: "source code is public",
        answerAfter: ".",
      },
      countries: {
        question: "Does it work in Switzerland and France?",
        answer:
          "Yes. Pulpe works with Swiss francs and euros, on the web and on iPhone.",
      },
      sync: {
        question: "How do I find my budgets across web and iPhone?",
        answer:
          "Sign in to the same account on both. Your budgets and your changes are synchronised automatically.",
      },
      deletion: {
        question: "How do I delete my account and my data?",
        answerBefore: "You can request deletion from your ",
        answerLink: "settings",
        answerAfter:
          ". The account and your data are then scheduled for deletion in three days, which gives you that window to change your mind. After it, they are removed from the active systems. Copies may remain temporarily in technical backups, then expire under the hosting provider’s retention policy.",
      },
    },
    contactHeading: "Your question isn’t here?",
    contactText:
      "Write to me directly. I build Pulpe alone and I answer myself.",
    contactGithub: "Bug or suggestion on GitHub",
  },

  guide: {
    metaTitle: "Template or budget: which one should you edit?",
    metaDescription:
      "Understand the difference between a template and a monthly budget in Pulpe, then know which one to edit on iPhone.",
    backToSupport: "Help",
    eyebrow: "Templates and budgets",
    heading: "Template or budget: which one should you edit?",
    intro:
      "The template prepares your ordinary months. A budget stands for one specific month.",
    differenceHeading: "The difference in one sentence.",
    template: {
      eyebrow: "The template",
      title: "Your starting point",
      text: "It holds your usual income, expenses and savings. It’s what prepares your monthly budgets without retyping everything.",
    },
    budget: {
      eyebrow: "The budget",
      title: "One specific month",
      text: "It matches August 2026, for instance. You can adjust it for that month without changing your usual starting point.",
    },
    choiceHeading: "Choose according to what you want to change.",
    choices: [
      { intent: "Change this month only", destination: "The month’s budget" },
      { intent: "Change my ordinary months", destination: "The template" },
      { intent: "Create next month", destination: "A new budget" },
      {
        intent: "Create another reusable starting point",
        destination: "A new template",
      },
    ],
    iphoneEyebrow: "On iPhone",
    iphoneHeading: "Both paths, step by step.",
    budgetSteps: {
      eyebrow: "A single month",
      title: "Edit a monthly budget",
      steps: [
        "Open the “Budgets” tab.",
        "Tap + to create next month’s budget, or open an existing month.",
        "Inside the budget, tap + to add a planned item.",
        "Tap an existing planned item to edit or delete it.",
      ],
    },
    modelSteps: {
      eyebrow: "Your ordinary months",
      title: "Edit the template",
      steps: [
        "Open the “Templates” tab.",
        "Tap + to create a new starting point, or open an existing template.",
        "Tap an existing planned item to edit it.",
        "Choose “Apply” to carry the change over to current and future budgets.",
      ],
    },
    protectedTitle: "Your adjustments stay protected",
    protectedParagraphs: [
      "When you choose “Apply”, Pulpe updates current and future budgets. A planned item you have already edited by hand inside a budget is not overwritten.",
      "On iPhone, you can create a template and edit its planned items. To add or remove a planned item in a template that already exists, use the web version for now.",
    ],
    contactHeading: "Still stuck?",
    contactText:
      "Write to me and say which screen you’re on. I’ll answer you directly.",
  },

  assistant: {
    promo: {
      status: "Connection in preparation",
      heading: "Your budget, in the conversation.",
      intro:
        "With ChatGPT or Claude, ask about your month, find an expense or ask the assistant to record it in Pulpe.",
      cta: "Explore the connection",
      examplesTitle: "Example questions",
      examples: [
        "How much can I still spend this month?",
        "Find my grocery expenses.",
        "Record yesterday’s restaurant expense.",
      ],
      availability:
        "Depends on your assistant’s features and your plan. The guide explains which platforms are available.",
    },
    dataSharing:
      "You choose what the assistant can read or change. The data it uses is sent to it and processed by its provider. You can cut off access at any time.",
    metaTitle: "Connect Pulpe to an AI assistant",
    metaDescription:
      "Connect Pulpe to ChatGPT, Claude or Claude Code: what the assistant can do, how to authorise it, and where to cut the access.",
    backToSupport: "Help",
    eyebrow: "AI assistants",
    heading: "Talk about your budget from your assistant",
    intro:
      "The public connection is in preparation. It will let you retrieve your figures and record an expense from ChatGPT or Claude. Here is how it works and the planned setup.",
    abilitiesHeading: "What your assistant can do.",
    abilities: [
      "Tell you what is left to spend this month, and where the figure comes from.",
      "Read your planned items, your activity and your savings goals.",
      "Record an expense, an income or a saving, then check it off.",
      "Spread a large expense over several months.",
      "Create the budget of a month from one of your templates.",
    ],
    sourceTitle: "The figures stay the ones from Pulpe",
    sourceText:
      "Pulpe supplies your budget figures to the assistant. Its explanations may contain mistakes: check Pulpe if in doubt.",
    modeHeading: "Decide what it is allowed to do.",
    modeIntro:
      "You choose when you authorise the connection. You can change your mind later: cut it, then set it up again in the other mode.",
    readMode: {
      eyebrow: "Read only",
      title: "It looks, it touches nothing",
      text: "It answers your questions about the current month and about your year. Nothing moves in your budgets, even if you ask for it.",
    },
    writeMode: {
      eyebrow: "Read and write",
      title: "It records for you",
      text: "It can add an expense, check it off or create next month’s budget. Review requested actions; confirmations also depend on your assistant’s settings.",
    },
    connectEyebrow: "The setup",
    connectHeading: "Connect Pulpe, once.",
    addressLabel: "The address to paste, the same everywhere",
    availabilityNote:
      "Claude supports remote connections on web, desktop and mobile. For ChatGPT, add it on the web. Capabilities vary by assistant, account and app. Pulpe is not yet published in their directories.",
    clients: [
      {
        name: "ChatGPT",
        steps: [
          "On ChatGPT web, open Plugins, click Add, then add a custom MCP server.",
          "Name it Pulpe, paste the address above, keep OAuth, then create the plugin.",
          "Click Connect Pulpe, authorise access in Pulpe, then select Pulpe in your conversation.",
        ],
      },
      {
        name: "Claude",
        steps: [
          "In Claude, open Customize > Connectors.",
          "Add a custom connector using the address above.",
          "Connect it to Pulpe, then enable it in your conversation.",
        ],
      },
      {
        name: "Claude Code",
        steps: [
          "Run the command below in your terminal.",
          "In Claude Code, open /mcp and start connecting to Pulpe.",
          "Authorise access in the browser, then return to the terminal.",
        ],
      },
    ],
    commandLabel: "In the terminal",
    consentTitle: "What you see when you authorise",
    consentSteps: [
      "You sign in to your Pulpe account, as you would on the web.",
      "You enter your code, the one that unlocks your amounts.",
      "You pick read only or read and write, then you confirm.",
    ],
    revokeHeading: "Cut the access whenever you want.",
    revokeText:
      "Cutting off access blocks future reads and changes. An action already in progress may finish. Data already sent is not deleted.",
    revokeSteps: [
      "Open Pulpe, then the settings.",
      "Go to the list of your connections.",
      "Cut the one you no longer want.",
    ],
    revokeNote:
      "Changing your code or recovering your vault also cuts every connection at once. That is deliberate: your assistants no longer have what it takes to open your amounts, and you connect them again whenever you want.",
    contactHeading: "Stuck on the setup?",
    contactText:
      "Write to me and name the assistant and the screen where you are stuck. I build Pulpe on my own and I answer myself.",
  },

  changelog: {
    metaTitle: "What’s new",
    metaDescription:
      "Every new feature and fix in Pulpe. Follow the updates to the web, iOS and Android apps.",
    heading: "What’s new",
    intro: "The latest updates to Pulpe.",
    sections: {
      features: "New",
      fixes: "Fixes",
      technical: "Technical",
    },
    githubRelease: "GitHub Release",
    frenchArchive: "Browse the complete archive in French",
  },

  androidBeta: {
    banner: {
      ariaLabel: "Android app test",
      title: "The Android app is coming.",
      text: "Help me test it before it launches.",
      cta: "I’m in",
      dismiss: "Close the invitation",
    },
    metaTitle: "Test Pulpe on Android",
    metaDescription:
      "Join the test of the Pulpe Android app in two steps. Free, two minutes, and you can leave whenever you like.",
    heading: "Try Pulpe on Android before everyone else.",
    intro:
      "The app is ready. Before I can publish it, Google asks me to have it tested. Two steps, two minutes, and you’re done.",
    promises: [
      "Free, no ads",
      "Two minutes",
      "Leave whenever you like",
      "No data sold",
    ],
    desktopNote:
      "Both steps happen on your Android phone. Open pulpe.app/android on it.",
    inApp: {
      title: "Open this page in Chrome",
      text: "The Instagram or Facebook browser isn’t signed in to your Google account, and the test needs it.",
      openChrome: "Open in Chrome",
      copyLink: "Copy the link",
      copied: "Link copied",
      manual:
        "Otherwise, tap ⋮ at the top right, then “Open in Chrome” or “Open in browser”.",
    },
    stepsHeading: "Two steps, two buttons.",
    join: {
      title: "Join the testers group",
      text: "Sign in to your Google account if asked, then tap “Join group”. That’s what gives you access to the test.",
      cta: "Join the group",
      mockAlt:
        "Preview of the group page on Google Groups, with the “Join group” button.",
      mockButton: "Join group",
    },
    install: {
      title: "Accept the test and install the app",
      text: "Tap “Become a tester”, then install Pulpe from the Play Store like any other app.",
      cta: "Become a tester",
      storeCta: "Install from the Play Store",
      mockAlt:
        "Preview of the test page on Google Play, with the “Become a tester” button.",
      mockButton: "Become a tester",
    },
    sameAccount:
      "Use the same Google account for both steps and on the Play Store.",
    whyHeading: "Why I’m asking",
    whyParagraphs: [
      "I’m Maxime, and I build Pulpe on my own, from Switzerland.",
      "To publish a new app, Google requires a group of testers to use it for two weeks. Your help is what will bring Pulpe to the Play Store for everyone.",
      "In return, you get the app before it launches and a direct line to me. I read every piece of feedback you send.",
    ],
    portraitAlt: "Maxime, creator of Pulpe",
    signature: "Maxime, creator of Pulpe",
    faqHeading: "If you get stuck",
    faq: {
      joinButton: {
        question: "I can’t see the “Join group” button",
        answer:
          "The button only appears once you’re signed in to your Google account. If you’re in Instagram or Facebook, open the page in Chrome first. And if the page says you’re already a member, go straight to step 2.",
      },
      install: {
        question: "It won’t install",
        answer:
          "After step 1, Google can take a few minutes to give you access. Wait a little, then open the step 2 link again. Also check that the Play Store uses the same Google account as the group.",
      },
      leave: {
        question: "How do I leave the test?",
        answer:
          "Open the step 2 link again and tap “Leave the program”. You can then uninstall the app and leave the group from its page. Nothing else to do.",
      },
    },
    contactText: "Still stuck? Write to me, I answer myself:",
  },

  notFound: {
    title: "This page doesn’t exist",
    text: "The Pulpe app has moved. You can reach it directly on its new domain.",
    appCta: "Go to the app",
    homeCta: "Back to home",
  },

  language: {
    switcherLabel: "Language",
  },
};

export default en;
