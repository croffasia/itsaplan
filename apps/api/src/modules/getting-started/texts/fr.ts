import type { GuideTexts } from './types';

export const fr: GuideTexts = {
  project: {
    name: 'Premiers pas',
    description:
      "Un petit guide d'It's a Plan. Supprimez ce projet quand vous n'en avez plus besoin.",
  },
  initiative: {
    title: "Configurer It's a Plan",
    description: [
      "Ce qu'il faut faire avant que votre équipe commence à travailler ici.",
      "Ceci est un exemple d'initiative. Son avancement progresse à mesure que vous terminez ses tickets.",
    ],
  },
  cycle: {
    name: 'Les deux premières semaines',
    goal: 'Tout configurer et démarrer le premier vrai projet.',
  },
  checklist: 'Étapes',
  issues: (links) => ({
    board: {
      title: 'Découvrir le tableau',
      description: [
        "Ce projet est un petit guide d'It's a Plan. Chaque ticket est une étape, à faire dans l'ordre que vous voulez.",
        "Vous regardez un ticket. Il a une description, une checklist et des propriétés comme l'état, la priorité et l'échéance. Cochez les étapes ci-dessous au fur et à mesure.",
        "Certains tickets ont une page des Documents en pièce jointe, qui en dit plus. Celui-ci a **Comment tout s'organise** : ce que sont les espaces de travail, les équipes et les projets, et où trouver leurs paramètres.",
        `Vous pouvez supprimer ce projet quand vous n'en avez plus besoin. Supprimez d'abord l'exemple d'initiative [Configurer It's a Plan](${links.initiative}), car il n'est pas supprimé avec le projet. Ouvrez ensuite les [projets de votre équipe](${links.teamProjects}) et choisissez **Supprimer le projet**.`,
      ],
      steps: [
        'Faites glisser ce ticket vers In Progress sur le tableau',
        'Définissez sa priorité et son échéance',
        'Sur le tableau, appuyez sur 2 pour afficher la liste et sur 1 pour revenir',
        'Appuyez sur ⌘K ou Ctrl+K et retrouvez ce ticket par son titre',
        'Appuyez sur N et créez votre propre ticket',
      ],
    },
    signUp: {
      title: "Choisir qui peut s'inscrire",
      description: [
        "Pour l'instant, toute personne qui ouvre ce site peut créer un compte. Si votre instance est accessible depuis Internet, changez cela en premier.",
        `Ouvrez [Authentification](${links.authentication}) pour choisir qui peut s'inscrire, et [Fournisseur d'authentification](${links.authProvider}) pour connecter Google ou l'authentification unique.`,
        "Pour tout ce que vous pouvez configurer d'autre en tant que propriétaire de l'instance, consultez la page jointe **Paramètres de toute l'instance**.",
      ],
      steps: [
        "Passez l'inscription en mode « Sur invitation »",
        "Connectez Google ou l'authentification unique, si votre équipe s'en sert",
      ],
    },
    email: {
      title: "Configurer l'e-mail",
      description: [
        "It's a Plan envoie des e-mails pour réinitialiser les mots de passe et pour les invitations. Sans cette configuration, personne ne peut réinitialiser un mot de passe oublié, et vous devez envoyer vous-même les liens d'invitation.",
        `Ouvrez [Fournisseur d'e-mail](${links.emailProvider}) pour en ajouter un.`,
      ],
      steps: ['Ajoutez un serveur SMTP ou Resend', 'Envoyez un e-mail de test'],
    },
    team: {
      title: 'Inviter votre équipe',
      description: [
        "Chaque personne rejoint d'abord votre équipe, puis les projets auxquels vous l'ajoutez.",
        `Ouvrez [Membres de l'équipe](${links.teamMembers}) pour inviter quelqu'un. Si l'e-mail n'est pas encore configuré, copiez le lien d'invitation et envoyez-le à cette personne en privé : quiconque possède le lien peut l'utiliser pour rejoindre l'équipe.`,
        'Deux pages sont jointes. **Membres et accès** explique quel rôle donner. **Équipes : créer, quitter, supprimer** vous aide quand une seule équipe ne suffit plus.',
      ],
      steps: [
        "Invitez un membre de l'équipe par e-mail ou avec un lien",
        'Ajoutez cette personne à un projet',
        'Assignez-lui un ticket',
      ],
    },
    project: {
      title: 'Créer votre premier projet',
      description: [
        'Un projet réunit le travail sur un produit, pour un client ou dans un service : son tableau, ses documents, ses cycles et ses membres.',
        "Vous venez d'un autre outil de suivi ? Créez d'abord le projet, puis ouvrez **Import/Export** dans ses paramètres et importez vos tickets.",
        'Pour modifier les colonnes, les types de tickets ou les champs, consultez la page jointe **Adapter un projet à votre travail**.',
      ],
      steps: [
        'Appuyez sur B et créez un projet pour du vrai travail',
        'Importez les tickets de votre ancien outil, si vous en avez un',
      ],
    },
    initiatives: {
      title: 'Comprendre les initiatives',
      description: [
        "Une initiative regroupe les tickets qui mènent à un même objectif, comme un lancement. Les tickets peuvent venir de différents projets. L'initiative montre ce qui est fait et si vous êtes dans les temps.",
        `Ce ticket fait partie d'un exemple d'initiative : [Configurer It's a Plan](${links.initiative}).`,
      ],
      steps: [
        "Ouvrez l'initiative dont ce ticket fait partie",
        'Regardez son avancement et sa santé',
        'Créez une initiative pour un objectif à vous',
      ],
    },
    cycles: {
      title: 'Comprendre les cycles',
      description: [
        "Un cycle est une période fixe, par exemple deux semaines. L'équipe choisit les tickets qu'elle compte terminer pendant ce temps. Les tickets non terminés peuvent passer au cycle suivant.",
        'Une initiative porte sur un objectif, un cycle sur une période. Un ticket peut faire partie des deux.',
        `Ce ticket est dans un exemple de cycle : [Les deux premières semaines](${links.cycle}).`,
      ],
      steps: [
        'Ouvrez le cycle en cours',
        'Ajoutez-y un autre ticket',
        "Terminez ce ticket et regardez l'avancement changer",
      ],
    },
    agent: {
      title: 'Ajouter un agent IA',
      description: [
        "Vous confiez un ticket à un agent comme à un membre de l'équipe. L'agent fait le travail et rend compte dans le ticket.",
        'Il y en a deux types :',
        `- **Interne** : il tourne ici, sur le modèle de votre choix. Ajoutez d'abord la clé d'un fournisseur d'IA dans [Intégrations](${links.integrations}).\n- **Externe** : il tourne sur votre machine ou votre serveur, par exemple Claude Code.`,
        `Ouvrez [Agents IA](${links.agents}) pour en créer un.`,
        'La page jointe **Comment travaillent les agents IA** explique ce qui lance un agent et où voir son travail et son coût.',
      ],
      steps: [
        "Ajoutez la clé d'un fournisseur d'IA ou configurez un agent sur votre machine",
        "Créez l'agent et ajoutez-le à votre projet",
        'Déléguez-lui un ticket',
      ],
    },
    repository: {
      title: 'Connecter un dépôt (facultatif)',
      description: [
        "Pour les équipes qui écrivent du code. Passez ce ticket si ce n'est pas votre cas.",
        "Les pull requests s'affichent alors sur les tickets concernés. Écrivez `Fixes KEY-123` dans une pull request, et ce ticket se ferme quand elle est fusionnée.",
        'Ouvrez **Dépôts** dans les paramètres de votre projet.',
      ],
      steps: [
        'Connectez un dépôt à votre projet',
        'Fusionnez une pull request et regardez son ticket se fermer',
      ],
    },
  }),
  pages: (links) => ({
    basics: {
      title: "Comment tout s'organise",
      content: [
        'Tout est réparti ici sur trois niveaux :',
        [
          "- **L'espace de travail** est toute votre entreprise.",
          "- **L'équipe** est un groupe de personnes et d'agents IA, avec leurs projets.",
          '- **Le projet** est un axe de travail, par exemple un produit ou un client. Il a son tableau, ses documents et ses cycles.',
        ],
        '## Qui voit quoi',
        [
          '- Les membres ne voient que les projets auxquels ils ont été ajoutés.',
          "- Les propriétaires et les responsables d'une équipe voient tous ses projets.",
          "- Le propriétaire et les responsables de l'espace de travail voient toutes ses équipes et tous ses projets.",
          "- Une page privée des Documents n'est visible que par son auteur et les personnes avec qui il la partage.",
        ],
        '## Où trouver les paramètres',
        [
          '| Paramètres | Où les ouvrir |',
          '| --- | --- |',
          '| De votre compte | Votre photo en haut à droite |',
          "| D'un projet | **Paramètres du projet** dans le menu du projet |",
          "| D'une équipe | **Projets** dans la barre latérale, puis l'engrenage à côté de **Équipes** |",
          "| De l'espace de travail | La tuile de l'espace de travail en haut à gauche, puis **Paramètres de l'espace de travail** |",
          "| De toute l'instance | Le bouclier en bas à gauche. Seul le propriétaire de l'instance le voit |",
        ],
      ],
    },
    teams: {
      title: 'Équipes : créer, quitter, supprimer',
      content: [
        'Une équipe est un groupe de personnes avec ses projets, ses agents IA et ses paramètres. Une seule équipe suffit à une petite entreprise. Créez-en une autre quand un groupe a besoin de ses propres projets et de ses propres responsables.',
        '## Créer une équipe',
        [
          '1. Ouvrez **Projets** dans la barre latérale.',
          '2. Cliquez sur **+** à côté de **Équipes** et saisissez un nom.',
        ],
        `Vous devenez propriétaire de la nouvelle équipe. Au départ, seul le propriétaire de l'espace de travail peut créer des équipes. Pour l'autoriser à d'autres, modifiez **Qui crée des équipes** dans les [Paramètres de l'espace de travail](${links.workspaceSettings}).`,
        '## Quitter une équipe',
        `Ouvrez les [paramètres de l'équipe](${links.teamSettings}) et choisissez **Quitter l'équipe**. Vous quittez aussi tous ses projets. Le dernier propriétaire ne peut pas partir : nommez d'abord un autre propriétaire.`,
        '## Supprimer une équipe',
        [
          `1. Supprimez ses [projets](${links.teamProjects}).`,
          `2. Supprimez ses [agents IA](${links.agents}).`,
          `3. Ouvrez les [paramètres de l'équipe](${links.teamSettings}) et choisissez **Supprimer l'équipe**.`,
        ],
        "Si c'est le propriétaire de l'espace de travail qui supprime l'équipe, ses pages des Documents sont supprimées avec elle. Tout autre propriétaire de l'équipe doit d'abord déplacer ou supprimer ces pages.",
        'Les membres gardent leur compte et leurs autres équipes. Une équipe supprimée ne peut pas être restaurée.',
      ],
    },
    access: {
      title: 'Membres et accès',
      content: [
        "L'accès dépend de deux choses : le rôle d'une personne dans l'équipe et son rôle dans chaque projet.",
        "## Rôles dans l'équipe",
        [
          "| Rôle | Ce qu'il permet |",
          '| --- | --- |',
          "| **Propriétaire** | Gère l'équipe : son nom, ses rôles et ses membres. A un accès complet à tous les projets de l'équipe |",
          "| **Responsable** | Crée et gère des projets, invite des personnes. Voit tous les projets de l'équipe et peut se désigner propriétaire de n'importe lequel |",
          '| **Membre** | Travaille dans les projets auxquels il a été ajouté |',
        ],
        `Vous choisissez le rôle au moment de l'invitation et pouvez le changer plus tard dans [Membres de l'équipe](${links.teamMembers}).`,
        '## Rôles dans un projet',
        "Un rôle de projet définit ce qu'une personne peut y faire : par exemple, modifier les tickets mais pas les paramètres. Les nouveaux venus reçoivent le rôle **Member**. Il permet de travailler avec les tickets, les initiatives, les cycles et les documents, mais pas de changer la configuration du projet.",
        `Besoin d'autre chose, par exemple un accès en lecture seule pour un client ? Créez votre propre rôle dans [Rôles de projet](${links.projectRoles}). Tous les projets de l'équipe peuvent l'utiliser.`,
        "## Quand quelqu'un part",
        `Retirez cette personne dans [Membres de l'équipe](${links.teamMembers}). Elle perd l'accès à tous les projets de l'équipe. Si elle est aussi responsable de l'espace de travail, retirez-la également de **Responsables** dans les [Paramètres de l'espace de travail](${links.workspaceSettings}), sinon elle verra toujours les projets. Ses tickets lui restent attribués : confiez-les à quelqu'un d'autre.`,
      ],
    },
    agents: {
      title: 'Comment travaillent les agents IA',
      content: [
        "Un agent IA appartient à une équipe et travaille dans les projets auxquels vous l'ajoutez, comme une personne.",
        "## Deux types d'agents",
        [
          `- **Interne** : il tourne ici, sur le modèle de votre choix. Il lui faut la clé d'un fournisseur d'IA, à ajouter dans [Intégrations](${links.integrations}).`,
          '- **Externe** : il tourne sur votre ordinateur ou votre serveur, par exemple Claude Code.',
        ],
        '## Ce qui lance un agent',
        [
          "- **Délégation :** choisissez l'agent comme délégué d'un ticket.",
          '- **Mention :** écrivez @ et son nom dans un commentaire sur un ticket ou une page.',
          "- **Chat :** écrivez-lui depuis l'Accueil ou dans un projet.",
          '- **Planification :** donnez-lui une tâche qui se répète, dans **Planifications** dans le menu du projet.',
          "- **Flux** (dans It's a Plan Pro) : plusieurs agents travaillent à tour de rôle, et chacun transmet son résultat au suivant. Configurez-le dans **Flux** dans le menu du projet.",
        ],
        "## Ce qu'un agent peut faire",
        'Son rôle dans le projet fixe les limites, comme pour les personnes. Vous pouvez aussi lui donner :',
        [
          `- Des [outils](${links.agentTools}), pour utiliser d'autres services.`,
          `- Des [compétences](${links.agentSkills}), pour les agents internes : des instructions que vous écrivez une fois et activez pour plusieurs agents.`,
        ],
        '## Vérifier son travail et son coût',
        [
          `- [Exécutions d'agents](${links.agentRuns}) montre ce qui est en cours, en attente ou en échec. Vous pouvez y arrêter une exécution.`,
          `- [Consommation](${links.agentUsage}) montre combien les agents ont dépensé en modèles.`,
        ],
      ],
    },
    setup: {
      title: 'Adapter un projet à votre travail',
      content: [
        "Un nouveau projet est prêt à l'emploi. Modifiez-le quand vous remarquez qu'il manque quelque chose. Tout se trouve dans **Paramètres du projet**.",
        [
          '| Section | À quoi elle sert |',
          '| --- | --- |',
          '| **Général** | Désactiver les sections inutiles, comme les cycles ou les notes. Leur contenu est conservé |',
          '| **États** | Renommer les colonnes du tableau ou ajouter les vôtres, par exemple Review |',
          '| **Types de tickets** | Séparer les différents types de travail, comme les bugs et les nouvelles fonctionnalités |',
          '| **Étiquettes** | Marquer les tickets par sujet pour pouvoir les filtrer |',
          '| **Champs personnalisés** | Garder vos propres données sur un ticket, comme un client ou un budget |',
          "| **Modèles de tickets** | Commencer des tickets similaires à partir d'un texte préparé |",
          "| **Actions** | Modifier plusieurs propriétés d'un ticket en un clic |",
        ],
        '## Commencez simplement',
        'La première semaine, gardez les colonnes standard et deux ou trois étiquettes. Chaque champ ajouté est un champ de plus à remplir.',
      ],
    },
    instance: {
      title: "Paramètres de toute l'instance",
      content: [
        "Vous avez créé le premier compte, vous êtes donc le propriétaire de l'instance. Vous seul pouvez ouvrir ces paramètres : cliquez sur le bouclier en bas à gauche.",
        [
          '| Section | Ce que vous y décidez |',
          '| --- | --- |',
          `| [Authentification](${links.authentication}) | Qui peut s'inscrire et comment on se connecte |`,
          `| [Fournisseur d'authentification](${links.authProvider}) | La connexion avec Google ou l'authentification unique |`,
          `| [Fournisseur d'e-mail](${links.emailProvider}) | Comment sont envoyés les e-mails de réinitialisation du mot de passe et les invitations |`,
          `| [Utilisateurs](${links.users}) | Tous les comptes : vérifier à quoi une personne a accès, ou supprimer un compte |`,
          `| [Rôles système](${links.systemRoles}) | Les rôles de projet que reçoit chaque équipe |`,
          `| [Stockage](${links.storage}) | La taille maximale des fichiers et l'espace accordé à chaque projet |`,
          `| [Général](${links.instanceGeneral}) | Les liens publics, l'accès à l'API et les limites des agents IA |`,
        ],
        '## À faire en premier',
        [
          "1. Choisissez qui peut s'inscrire, si ce site est accessible depuis Internet.",
          "2. Configurez l'e-mail. Sans lui, personne ne peut réinitialiser un mot de passe oublié.",
        ],
      ],
    },
    hosting: {
      title: 'Votre serveur ou Cloud',
      content: [
        "Vous pouvez faire tourner It's a Plan sur votre serveur, ou nous pouvons nous en charger dans It's a Plan Cloud. L'application est la même. La différence, c'est qui s'en occupe.",
        [
          '|  | Votre serveur | Cloud |',
          '| --- | --- | --- |',
          "| **Serveur** | Vous l'installez et le payez | Nous nous en occupons |",
          '| **Mises à jour** | Vous les installez | Nous les installons |',
          '| **Sauvegardes** | Vous programmez les sauvegardes régulières. Une copie de la base est aussi enregistrée avant une mise à jour qui la modifie | Nous les faisons chaque jour |',
          '| **Adresse** | Votre propre domaine | Une adresse comme acme.itsaplan.cloud |',
          "| **Où sont les données** | Sur votre serveur | Dans une base séparée, sur des serveurs situés dans l'UE |",
          '| **Personnes** | Sans limite | Sans limite |',
          "| **Stockage et exécutions d'agents** | Selon la capacité de votre serveur | Selon l'offre |",
          "| **Prix** | L'édition Community est gratuite. Team et Pro sont payantes, à un prix unique pour toute l'instance | Paiement par espace de travail, licence Team ou Pro incluse |",
        ],
        "Dans les deux cas, les agents IA utilisent vos propres clés, et vous payez directement le fournisseur d'IA.",
        '## Que choisir',
        [
          "- **Votre serveur**, si quelqu'un dans l'équipe peut s'en occuper ou si vos données doivent rester chez vous.",
          '- **Cloud**, si vous ne voulez pas gérer les serveurs, les mises à jour et les sauvegardes.',
        ],
        'Prix actuels : [Cloud](https://itsaplan.dev/cloud), [Team et Pro pour votre serveur](https://itsaplan.dev/pro).',
      ],
    },
  }),
};
