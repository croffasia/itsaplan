import type { GuideTexts } from './types';

export const it: GuideTexts = {
  project: {
    name: 'Primi passi',
    description: "Una breve guida a It's a Plan. Elimina questo progetto quando non ti serve più.",
  },
  initiative: {
    title: "Configurare It's a Plan",
    description: [
      'Cosa fare prima che il team inizi a lavorare qui.',
      "Questa è un'iniziativa di esempio. Il suo avanzamento cresce man mano che completi le sue issue.",
    ],
  },
  cycle: {
    name: 'Le prime due settimane',
    goal: 'Configurare tutto e avviare il primo progetto vero.',
  },
  checklist: 'Passaggi',
  issues: (links) => ({
    board: {
      title: 'Scopri la bacheca',
      description: [
        "Questo progetto è una breve guida a It's a Plan. Ogni issue è un passo e puoi farle nell'ordine che preferisci.",
        'Stai guardando una issue. Ha una descrizione, una checklist e proprietà come stato, priorità e scadenza. Spunta i passaggi qui sotto man mano che li completi.',
        'Ad alcune issue è allegata una pagina dei Documenti che spiega di più. A questa è allegata **Come si organizza tutto**: cosa sono workspace, team e progetti e dove trovare le loro impostazioni.',
        `Puoi eliminare questo progetto quando non ti serve più. Elimina prima l'iniziativa di esempio [Configurare It's a Plan](${links.initiative}), perché non viene eliminata insieme al progetto. Poi apri i [progetti del tuo team](${links.teamProjects}) e scegli **Elimina progetto**.`,
      ],
      steps: [
        'Trascina questa issue in In Progress sulla bacheca',
        'Imposta la sua priorità e la sua scadenza',
        'Sulla bacheca premi 2 per la tabella e 1 per tornare indietro',
        'Premi ⌘K o Ctrl+K e trova questa issue dal titolo',
        'Premi N e crea una issue tua',
      ],
    },
    signUp: {
      title: 'Scegli chi può registrarsi',
      description: [
        'Al momento chiunque apra questo sito può creare un account. Se la tua istanza è su internet, cambia prima di tutto questo.',
        `Apri [Autenticazione](${links.authentication}) per scegliere chi può registrarsi e [Provider di autenticazione](${links.authProvider}) per collegare Google o il single sign-on.`,
        "Tutto il resto che puoi configurare come proprietario dell'istanza è nella pagina allegata **Impostazioni di tutta l'istanza**.",
      ],
      steps: [
        'Imposta la registrazione su «Solo invito»',
        'Collega Google o il single sign-on, se il tuo team lo usa',
      ],
    },
    email: {
      title: "Configura l'email",
      description: [
        "It's a Plan invia email per reimpostare le password e per gli inviti. Finché non la configuri, nessuno può reimpostare una password dimenticata e i link di invito devi inviarli tu.",
        `Apri [Provider email](${links.emailProvider}) per aggiungerne uno.`,
      ],
      steps: ['Aggiungi un server SMTP o Resend', "Invia un'email di test"],
    },
    team: {
      title: 'Invita il tuo team',
      description: [
        'Ogni persona entra prima nel tuo team e poi nei progetti a cui la aggiungi.',
        `Apri [Membri della squadra](${links.teamMembers}) per invitare qualcuno. Se l'email non è ancora configurata, copia il link di invito e invialo a quella persona in privato: chiunque abbia il link può usarlo per unirsi.`,
        'Sono allegate due pagine. **Persone e accesso** spiega quale ruolo assegnare. **Team: creare, lasciare, eliminare** ti aiuta quando un solo team non basta.',
      ],
      steps: [
        'Invita una persona del team via email o con un link',
        'Aggiungila a un progetto',
        'Assegnale una issue',
      ],
    },
    project: {
      title: 'Crea il tuo primo progetto',
      description: [
        'Un progetto raccoglie il lavoro su un prodotto, un cliente o un reparto: bacheca, documenti, cicli e persone.',
        'Arrivi da un altro strumento? Crea prima il progetto, poi apri **Importa/Esporta** nelle sue impostazioni e importa le tue issue.',
        'Per modificare colonne, tipi di issue o campi, vedi la pagina allegata **Adatta un progetto al tuo lavoro**.',
      ],
      steps: [
        'Premi B e crea un progetto per il lavoro vero',
        'Importa le issue dal tuo vecchio strumento, se ne hai uno',
      ],
    },
    initiatives: {
      title: 'Scopri come funzionano le iniziative',
      description: [
        "Un'iniziativa raggruppa le issue che portano a un unico obiettivo, per esempio un lancio. Le issue possono venire da progetti diversi. L'iniziativa mostra quanto è stato fatto e se sei in tempo.",
        `Questa issue fa parte di un'iniziativa di esempio: [Configurare It's a Plan](${links.initiative}).`,
      ],
      steps: [
        "Apri l'iniziativa di cui fa parte questa issue",
        'Guarda il suo avanzamento e la sua salute',
        "Crea un'iniziativa per un tuo obiettivo",
      ],
    },
    cycles: {
      title: 'Scopri come funzionano i cicli',
      description: [
        'Un ciclo è un periodo fisso, per esempio due settimane. Il team sceglie le issue che conta di finire in quel tempo. Quelle non completate possono passare al ciclo successivo.',
        "Un'iniziativa riguarda un obiettivo, un ciclo riguarda il tempo. Una issue può stare in entrambi.",
        `Questa issue è in un ciclo di esempio: [Le prime due settimane](${links.cycle}).`,
      ],
      steps: [
        'Apri il ciclo attuale',
        "Aggiungi un'altra issue",
        "Completa questa issue e guarda come cambia l'avanzamento",
      ],
    },
    agent: {
      title: 'Aggiungi un agente AI',
      description: [
        "Affidi una issue a un agente come la affidi a una persona del team. L'agente fa il lavoro e riferisce nella issue.",
        'Ce ne sono di due tipi:',
        `- **Interno**: lavora qui, con il modello che scegli. Aggiungi prima la chiave di un provider AI in [Integrazioni](${links.integrations}).\n- **Esterno**: lavora sul tuo computer o server, per esempio Claude Code.`,
        `Apri [Agenti AI](${links.agents}) per crearne uno.`,
        'La pagina allegata **Come lavorano gli agenti AI** spiega cosa avvia un agente e dove vedere il suo lavoro e i suoi costi.',
      ],
      steps: [
        'Aggiungi la chiave di un provider AI o configura un agente sul tuo computer',
        "Crea l'agente e aggiungilo al tuo progetto",
        'Delegagli una issue',
      ],
    },
    repository: {
      title: 'Collega un repository (facoltativo)',
      description: [
        'Per i team che scrivono codice. Se il tuo non lo fa, salta questa issue.',
        'Le pull request compaiono così nelle issue a cui si riferiscono. Scrivi `Fixes KEY-123` in una pull request e quella issue si chiude al merge.',
        'Apri **Repository** nelle impostazioni del tuo progetto.',
      ],
      steps: [
        'Collega un repository al tuo progetto',
        'Fai il merge di una pull request e guarda la sua issue chiudersi',
      ],
    },
  }),
  pages: (links) => ({
    basics: {
      title: 'Come si organizza tutto',
      content: [
        'Qui tutto è diviso in tre livelli:',
        [
          '- **Workspace**: tutta la tua azienda.',
          '- **Team**: un gruppo di persone e agenti AI, con i loro progetti.',
          '- **Progetto**: un filone di lavoro, per esempio un prodotto o un cliente. Ha la sua bacheca, i suoi documenti e i suoi cicli.',
        ],
        '## Chi vede cosa',
        [
          '- I membri vedono solo i progetti a cui sono stati aggiunti.',
          '- I proprietari e i manager di un team vedono tutti i suoi progetti.',
          '- Il proprietario e i manager del workspace vedono tutti i suoi team e progetti.',
          '- Una pagina privata dei Documenti è visibile solo al suo autore e alle persone con cui la condivide.',
        ],
        '## Dove trovare le impostazioni',
        [
          '| Impostazioni | Dove aprirle |',
          '| --- | --- |',
          '| Del tuo account | La tua foto in alto a destra |',
          '| Di un progetto | **Impostazioni del progetto** nel menu del progetto |',
          "| Di un team | **Progetti** nella barra laterale, poi l'ingranaggio accanto a **Team** |",
          '| Del workspace | Il riquadro del workspace in alto a sinistra, poi **Impostazioni del workspace** |',
          "| Di tutta l'istanza | Lo scudo in basso a sinistra. Lo vede solo il proprietario dell'istanza |",
        ],
      ],
    },
    teams: {
      title: 'Team: creare, lasciare, eliminare',
      content: [
        'Un team è un gruppo di persone con i propri progetti, agenti AI e impostazioni. A una piccola azienda ne basta uno. Creane un altro quando un gruppo ha bisogno dei propri progetti e dei propri manager.',
        '## Creare un team',
        [
          '1. Apri **Progetti** nella barra laterale.',
          '2. Premi **+** accanto a **Team** e inserisci un nome.',
        ],
        `Diventi il proprietario del nuovo team. All'inizio solo il proprietario del workspace può creare team. Per permetterlo ad altri, modifica **Chi crea squadre** nelle [Impostazioni del workspace](${links.workspaceSettings}).`,
        '## Lasciare un team',
        `Apri le [impostazioni del team](${links.teamSettings}) e scegli **Lascia la squadra**. Lasci anche tutti i suoi progetti. L'ultimo proprietario non può andarsene: prima deve nominarne un altro.`,
        '## Eliminare un team',
        [
          `1. Elimina i suoi [progetti](${links.teamProjects}).`,
          `2. Elimina i suoi [agenti AI](${links.agents}).`,
          `3. Apri le [impostazioni del team](${links.teamSettings}) e scegli **Elimina squadra**.`,
        ],
        'Se a eliminare il team è il proprietario del workspace, vengono eliminate anche le sue pagine nei Documenti. Qualsiasi altro proprietario del team deve prima spostare o eliminare quelle pagine.',
        'Le persone mantengono il loro account e gli altri team. Un team eliminato non si può ripristinare.',
      ],
    },
    access: {
      title: 'Persone e accesso',
      content: [
        "L'accesso ha due parti: il ruolo di una persona nel team e il suo ruolo in ogni progetto.",
        '## Ruoli in un team',
        [
          '| Ruolo | Cosa può fare |',
          '| --- | --- |',
          '| **Proprietario** | Gestisce il team: il nome, i ruoli e chi ne fa parte. Ha accesso completo a tutti i progetti del team |',
          '| **Manager** | Crea e gestisce progetti e invita persone. Vede tutti i progetti del team e può rendersi proprietario di ognuno di essi |',
          '| **Membro** | Lavora nei progetti a cui è stato aggiunto |',
        ],
        `Il ruolo si sceglie quando si invita qualcuno e si può cambiare più tardi in [Membri della squadra](${links.teamMembers}).`,
        '## Ruoli in un progetto',
        'Il ruolo di progetto stabilisce cosa può fare una persona: per esempio, modificare le issue ma non le impostazioni. Le persone nuove ricevono il ruolo **Member**. Permette di lavorare con issue, iniziative, cicli e documenti, ma non di cambiare la configurazione del progetto.',
        `Ti serve altro, per esempio un accesso in sola lettura per un cliente? Crea un tuo ruolo in [Ruoli di progetto](${links.projectRoles}). Tutti i progetti del team possono usarlo.`,
        '## Quando qualcuno se ne va',
        `Rimuovi la persona in [Membri della squadra](${links.teamMembers}). Perde l'accesso a tutti i progetti del team. Se è anche manager del workspace, rimuovila pure da **Manager** nelle [Impostazioni del workspace](${links.workspaceSettings}), altrimenti continuerà a vedere i progetti. Le sue issue restano assegnate a lei, quindi affidale a qualcun altro.`,
      ],
    },
    agents: {
      title: 'Come lavorano gli agenti AI',
      content: [
        'Un agente AI appartiene a un team e lavora nei progetti a cui lo aggiungi, proprio come una persona.',
        '## Due tipi di agenti',
        [
          `- **Interno**: lavora qui, con il modello che scegli. Ha bisogno della chiave di un provider AI, che si aggiunge in [Integrazioni](${links.integrations}).`,
          '- **Esterno**: lavora sul tuo computer o server, per esempio Claude Code.',
        ],
        '## Cosa avvia un agente',
        [
          "- **Delega:** scegli l'agente come delegato di una issue.",
          '- **Menzione:** scrivi @ e il suo nome in un commento a una issue o a una pagina.',
          '- **Chat:** scrivigli dalla Home o in un progetto.',
          '- **Pianificazione:** dagli un compito che si ripete, in **Pianificazioni** nel menu del progetto.',
          "- **Workflow** (in It's a Plan Pro): più agenti lavorano a turno e ognuno passa il risultato al successivo. Configuralo in **Workflow** nel menu del progetto.",
        ],
        '## Cosa può fare un agente',
        'I limiti li fissa il suo ruolo nel progetto, come per le persone. Puoi anche dargli:',
        [
          `- [Strumenti](${links.agentTools}), per usare altri servizi.`,
          `- [Skill](${links.agentSkills}), per gli agenti interni: istruzioni che scrivi una volta e attivi per più agenti.`,
        ],
        '## Controllare il lavoro e i costi',
        [
          `- [Esecuzioni degli agenti](${links.agentRuns}) mostra cosa è in corso, cosa è in attesa e cosa non è riuscito. Da lì puoi fermare un'esecuzione.`,
          `- [Utilizzo](${links.agentUsage}) mostra quanto hanno speso gli agenti per i modelli.`,
        ],
      ],
    },
    setup: {
      title: 'Adatta un progetto al tuo lavoro',
      content: [
        "Un nuovo progetto è subito pronto all'uso. Modificalo quando noti che manca qualcosa. Trovi tutto in **Impostazioni del progetto**.",
        [
          '| Sezione | A cosa serve |',
          '| --- | --- |',
          '| **Generale** | Disattivare le sezioni che non ti servono, come i cicli o le note. Il loro contenuto resta |',
          '| **Stati** | Rinominare le colonne della bacheca o aggiungerne di tue, per esempio Review |',
          '| **Tipi di issue** | Separare tipi di lavoro diversi, come bug e nuove funzioni |',
          '| **Etichette** | Contrassegnare le issue per argomento, così da poterle filtrare |',
          '| **Campi personalizzati** | Tenere dati tuoi su una issue, come un cliente o un budget |',
          '| **Modelli di issue** | Iniziare issue simili da un testo già pronto |',
          '| **Azioni** | Cambiare più proprietà di una issue con un solo pulsante |',
        ],
        '## Parti dal semplice',
        'Per la prima settimana usa le colonne standard e due o tre etichette. Ogni campo in più è una cosa in più da compilare.',
      ],
    },
    instance: {
      title: "Impostazioni di tutta l'istanza",
      content: [
        "Hai creato il primo account, quindi sei il proprietario dell'istanza. Solo tu puoi aprire queste impostazioni: premi lo scudo in basso a sinistra.",
        [
          '| Sezione | Cosa si decide lì |',
          '| --- | --- |',
          `| [Autenticazione](${links.authentication}) | Chi può registrarsi e come si accede |`,
          `| [Provider di autenticazione](${links.authProvider}) | L'accesso con Google o il single sign-on |`,
          `| [Provider email](${links.emailProvider}) | Come vengono inviati il ripristino della password e gli inviti |`,
          `| [Utenti](${links.users}) | Tutti gli account: controllare a cosa ha accesso una persona o eliminare un account |`,
          `| [Ruoli di sistema](${links.systemRoles}) | I ruoli di progetto che riceve ogni team |`,
          `| [Archiviazione](${links.storage}) | Quanto possono essere grandi i file e quanto spazio ha un progetto |`,
          `| [Generale](${links.instanceGeneral}) | Link pubblici, accesso all'API e limiti per gli agenti AI |`,
        ],
        '## Da fare per primo',
        [
          '1. Scegli chi può registrarsi, se questo sito è raggiungibile da internet.',
          "2. Configura l'email. Senza, nessuno può reimpostare una password dimenticata.",
        ],
      ],
    },
    hosting: {
      title: 'Il tuo server o Cloud',
      content: [
        "Puoi usare It's a Plan sul tuo server, oppure possiamo gestirlo noi in It's a Plan Cloud. L'app è la stessa. La differenza è chi se ne occupa.",
        [
          '|  | Il tuo server | Cloud |',
          '| --- | --- | --- |',
          '| **Server** | Lo configuri e lo paghi tu | Ce ne occupiamo noi |',
          '| **Aggiornamenti** | Li installi tu | Li installiamo noi |',
          '| **Backup** | Quelli regolari li configuri tu. In più viene salvata una copia del database prima che un aggiornamento lo modifichi | Li facciamo ogni giorno |',
          '| **Indirizzo** | Il tuo dominio | Un indirizzo come acme.itsaplan.cloud |',
          "| **Dove sono i dati** | Sul tuo server | In un database separato, su server nell'UE |",
          '| **Persone** | Senza limiti | Senza limiti |',
          '| **Spazio ed esecuzioni degli agenti** | Quanto regge il tuo server | Dipende dal piano |',
          "| **Prezzo** | L'edizione Community è gratuita. Team e Pro sono a pagamento, con un prezzo unico per tutta l'istanza | Si paga per workspace, con una licenza Team o Pro inclusa |",
        ],
        'In entrambi i casi gli agenti AI usano le tue chiavi e paghi direttamente il provider AI.',
        '## Quale scegliere',
        [
          '- **Il tuo server**, se qualcuno nel team può occuparsene o i dati devono restare da te.',
          '- **Cloud**, se non vuoi occuparti di server, aggiornamenti e backup.',
        ],
        'Prezzi attuali: [Cloud](https://itsaplan.dev/cloud), [Team e Pro per il tuo server](https://itsaplan.dev/pro).',
      ],
    },
  }),
};
