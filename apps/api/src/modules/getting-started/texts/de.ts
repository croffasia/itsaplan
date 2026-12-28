import type { GuideTexts } from './types';

export const de: GuideTexts = {
  project: {
    name: 'Erste Schritte',
    description:
      "Eine kurze Anleitung für It's a Plan. Löschen Sie dieses Projekt, wenn Sie es nicht mehr brauchen.",
  },
  initiative: {
    title: "It's a Plan einrichten",
    description: [
      'Was zu tun ist, bevor Ihr Team hier mit der Arbeit beginnt.',
      'Dies ist eine Beispielinitiative. Ihr Fortschritt wächst, wenn Sie die Vorgänge darin abschließen.',
    ],
  },
  cycle: {
    name: 'Die ersten zwei Wochen',
    goal: 'Alles einrichten und das erste echte Projekt starten.',
  },
  checklist: 'Schritte',
  issues: (links) => ({
    board: {
      title: 'Lernen Sie das Board kennen',
      description: [
        "Dieses Projekt ist eine kurze Anleitung für It's a Plan. Jeder Vorgang ist ein Schritt, die Reihenfolge ist frei.",
        'Sie sehen gerade einen Vorgang. Er hat eine Beschreibung, eine Checkliste und Eigenschaften wie Status, Priorität und Fälligkeitsdatum. Haken Sie die Schritte unten ab, wenn sie erledigt sind.',
        'An einigen Vorgängen hängt eine Seite aus den Dokumenten, die mehr erklärt. An diesem ist es **Wie alles zusammenhängt**: was Workspaces, Teams und Projekte sind und wo Sie ihre Einstellungen finden.',
        `Wenn Sie das Projekt nicht mehr brauchen, können Sie es löschen. Löschen Sie zuerst die Beispielinitiative [It's a Plan einrichten](${links.initiative}), denn sie wird nicht zusammen mit dem Projekt gelöscht. Öffnen Sie dann die [Projekte Ihres Teams](${links.teamProjects}) und wählen Sie **Projekt löschen**.`,
      ],
      steps: [
        'Ziehen Sie diesen Vorgang auf dem Board nach In Progress',
        'Legen Sie seine Priorität und sein Fälligkeitsdatum fest',
        'Drücken Sie auf dem Board 2 für die Tabelle und 1, um zurückzukehren',
        'Drücken Sie ⌘K oder Strg+K und suchen Sie diesen Vorgang nach seinem Titel',
        'Drücken Sie N und erstellen Sie einen eigenen Vorgang',
      ],
    },
    signUp: {
      title: 'Festlegen, wer sich registrieren kann',
      description: [
        'Im Moment kann jeder, der diese Website öffnet, ein Konto erstellen. Wenn Ihre Instanz im Internet erreichbar ist, ändern Sie das zuerst.',
        `Unter [Authentifizierung](${links.authentication}) legen Sie fest, wer sich registrieren kann. Unter [Authentifizierungsanbieter](${links.authProvider}) verbinden Sie Google oder Single Sign-on.`,
        'Alles Weitere, was Sie als Instanzinhaber einrichten können, steht auf der angehängten Seite **Einstellungen der ganzen Instanz**.',
      ],
      steps: [
        'Stellen Sie die Registrierung auf „Nur auf Einladung“',
        'Verbinden Sie Google oder Single Sign-on, falls Ihr Team es nutzt',
      ],
    },
    email: {
      title: 'E-Mail einrichten',
      description: [
        "It's a Plan verschickt E-Mails zum Zurücksetzen von Passwörtern und für Einladungen. Solange E-Mail nicht eingerichtet ist, lässt sich ein vergessenes Passwort nicht zurücksetzen, und Einladungslinks müssen Sie selbst verschicken.",
        `Öffnen Sie [E-Mail-Anbieter](${links.emailProvider}), um einen hinzuzufügen.`,
      ],
      steps: ['Fügen Sie einen SMTP-Server oder Resend hinzu', 'Senden Sie eine Test-E-Mail'],
    },
    team: {
      title: 'Laden Sie Ihr Team ein',
      description: [
        'Neue Personen treten zuerst Ihrem Team bei und dann den Projekten, zu denen Sie sie hinzufügen.',
        `Öffnen Sie [Teammitglieder](${links.teamMembers}), um jemanden einzuladen. Wenn E-Mail noch nicht eingerichtet ist, kopieren Sie den Einladungslink und senden Sie ihn dieser Person direkt: Wer den Link hat, kann damit beitreten.`,
        'Zwei Seiten sind angehängt. **Personen und Zugriff** erklärt, welche Rolle Sie vergeben. **Teams: erstellen, verlassen, löschen** hilft, wenn ein Team nicht mehr reicht.',
      ],
      steps: [
        'Laden Sie jemanden per E-Mail oder Link ein',
        'Fügen Sie die Person zu einem Projekt hinzu',
        'Weisen Sie ihr einen Vorgang zu',
      ],
    },
    project: {
      title: 'Erstellen Sie Ihr erstes Projekt',
      description: [
        'Ein Projekt enthält die Arbeit an einem Produkt, für einen Kunden oder in einer Abteilung: Board, Dokumente, Zyklen und Personen.',
        'Sie wechseln von einem anderen Tracker? Erstellen Sie zuerst das Projekt, öffnen Sie dann **Import/Export** in seinen Einstellungen und übernehmen Sie Ihre Vorgänge.',
        'Wie Sie Spalten, Vorgangstypen und Felder ändern, steht auf der angehängten Seite **Ein Projekt an Ihre Arbeit anpassen**.',
      ],
      steps: [
        'Drücken Sie B und erstellen Sie ein Projekt für echte Arbeit',
        'Importieren Sie Vorgänge aus Ihrem alten Tracker, falls Sie einen haben',
      ],
    },
    initiatives: {
      title: 'So funktionieren Initiativen',
      description: [
        'Eine Initiative bündelt Vorgänge, die zu einem Ziel führen, zum Beispiel zu einem Produktstart. Die Vorgänge können aus verschiedenen Projekten stammen. Die Initiative zeigt, wie viel erledigt ist und ob Sie im Zeitplan liegen.',
        `Dieser Vorgang gehört zu einer Beispielinitiative: [It's a Plan einrichten](${links.initiative}).`,
      ],
      steps: [
        'Öffnen Sie die Initiative, zu der dieser Vorgang gehört',
        'Sehen Sie sich ihren Fortschritt und Zustand an',
        'Erstellen Sie eine Initiative für ein eigenes Ziel',
      ],
    },
    cycles: {
      title: 'So funktionieren Zyklen',
      description: [
        'Ein Zyklus ist ein fester Zeitraum, zum Beispiel zwei Wochen. Das Team wählt die Vorgänge aus, die es in dieser Zeit abschließen will. Unerledigte Vorgänge können in den nächsten Zyklus wandern.',
        'Bei einer Initiative geht es um ein Ziel, bei einem Zyklus um die Zeit. Ein Vorgang kann zu beidem gehören.',
        `Dieser Vorgang gehört zu einem Beispielzyklus: [Die ersten zwei Wochen](${links.cycle}).`,
      ],
      steps: [
        'Öffnen Sie den aktuellen Zyklus',
        'Fügen Sie einen weiteren Vorgang hinzu',
        'Schließen Sie diesen Vorgang ab und sehen Sie, wie sich der Fortschritt ändert',
      ],
    },
    agent: {
      title: 'Einen KI-Agenten hinzufügen',
      description: [
        'Sie geben einem Agenten einen Vorgang genauso wie einem Teammitglied. Der Agent erledigt die Arbeit und berichtet im Vorgang.',
        'Es gibt zwei Arten:',
        `- **Intern** läuft hier, mit einem Modell Ihrer Wahl. Fügen Sie zuerst unter [Integrationen](${links.integrations}) den Schlüssel eines KI-Anbieters hinzu.\n- **Extern** läuft auf Ihrem eigenen Rechner oder Server, zum Beispiel Claude Code.`,
        `Öffnen Sie [KI-Agenten](${links.agents}), um einen zu erstellen.`,
        'Die angehängte Seite **Wie KI-Agenten arbeiten** erklärt, was einen Agenten startet und wo Sie seine Arbeit und Kosten sehen.',
      ],
      steps: [
        'Fügen Sie den Schlüssel eines KI-Anbieters hinzu oder richten Sie einen Agenten auf Ihrem Rechner ein',
        'Erstellen Sie den Agenten und fügen Sie ihn zu Ihrem Projekt hinzu',
        'Delegieren Sie ihm einen Vorgang',
      ],
    },
    repository: {
      title: 'Ein Repository verbinden (optional)',
      description: [
        'Für Teams, die Code schreiben. Überspringen Sie diesen Vorgang, wenn Ihres keinen schreibt.',
        'Pull Requests erscheinen dann an den Vorgängen, zu denen sie gehören. Schreiben Sie `Fixes KEY-123` in einen Pull Request, und dieser Vorgang wird beim Merge geschlossen.',
        'Öffnen Sie **Repositories** in den Einstellungen Ihres Projekts.',
      ],
      steps: [
        'Verbinden Sie ein Repository mit Ihrem Projekt',
        'Mergen Sie einen Pull Request und sehen Sie, wie sein Vorgang geschlossen wird',
      ],
    },
  }),
  pages: (links) => ({
    basics: {
      title: 'Wie alles zusammenhängt',
      content: [
        'Alles ist hier auf drei Ebenen verteilt:',
        [
          '- **Workspace** ist Ihr ganzes Unternehmen.',
          '- **Team** ist eine Gruppe von Personen und KI-Agenten mit ihren Projekten.',
          '- **Projekt** ist ein Arbeitsbereich, zum Beispiel ein Produkt oder ein Kunde. Es hat ein eigenes Board, eigene Dokumente und Zyklen.',
        ],
        '## Wer was sieht',
        [
          '- Mitglieder sehen nur die Projekte, zu denen sie hinzugefügt wurden.',
          '- Inhaber und Manager eines Teams sehen alle Projekte dieses Teams.',
          '- Der Inhaber und die Manager des Workspace sehen alle Teams und Projekte darin.',
          '- Eine private Seite in den Dokumenten sehen nur ihr Autor und die Personen, für die er sie freigibt.',
        ],
        '## Wo Sie die Einstellungen finden',
        [
          '| Einstellungen für | Wo Sie sie öffnen |',
          '| --- | --- |',
          '| Ihr Konto | Ihr Bild oben rechts |',
          '| Ein Projekt | **Projekteinstellungen** im Menü des Projekts |',
          '| Ein Team | **Projekte** in der Seitenleiste, dann das Zahnrad neben **Teams** |',
          '| Den Workspace | Die Workspace-Kachel oben links, dann **Workspace-Einstellungen** |',
          '| Die ganze Instanz | Das Schild-Symbol unten links. Nur der Instanzinhaber sieht es |',
        ],
      ],
    },
    teams: {
      title: 'Teams: erstellen, verlassen, löschen',
      content: [
        'Ein Team ist eine Gruppe von Personen mit eigenen Projekten, KI-Agenten und Einstellungen. Für ein kleines Unternehmen reicht ein Team. Erstellen Sie ein weiteres, wenn eine Gruppe eigene Projekte und eigene Manager braucht.',
        '## Team erstellen',
        [
          '1. Öffnen Sie **Projekte** in der Seitenleiste.',
          '2. Klicken Sie auf **+** neben **Teams** und geben Sie einen Namen ein.',
        ],
        `Sie werden Inhaber des neuen Teams. Anfangs kann nur der Inhaber des Workspace Teams erstellen. Um es anderen zu erlauben, ändern Sie **Wer Teams erstellt** in den [Workspace-Einstellungen](${links.workspaceSettings}).`,
        '## Team verlassen',
        `Öffnen Sie die [Einstellungen des Teams](${links.teamSettings}) und wählen Sie **Team verlassen**. Sie verlassen damit auch alle seine Projekte. Der letzte Inhaber kann das Team nicht verlassen: Machen Sie zuerst eine andere Person zum Inhaber.`,
        '## Team löschen',
        [
          `1. Löschen Sie seine [Projekte](${links.teamProjects}).`,
          `2. Löschen Sie seine [KI-Agenten](${links.agents}).`,
          `3. Öffnen Sie die [Einstellungen des Teams](${links.teamSettings}) und wählen Sie **Team löschen**.`,
        ],
        'Löscht der Inhaber des Workspace das Team, werden auch die Dokumente des Teams gelöscht. Jeder andere Teaminhaber muss diese Seiten vorher verschieben oder löschen.',
        'Die Personen behalten ihre Konten und ihre anderen Teams. Ein gelöschtes Team lässt sich nicht wiederherstellen.',
      ],
    },
    access: {
      title: 'Personen und Zugriff',
      content: [
        'Der Zugriff besteht aus zwei Teilen: der Rolle einer Person im Team und ihrer Rolle in jedem Projekt.',
        '## Rollen im Team',
        [
          '| Rolle | Was sie darf |',
          '| --- | --- |',
          '| **Inhaber** | Leitet das Team: Name, Rollen und Mitglieder. Hat vollen Zugriff auf alle Projekte des Teams |',
          '| **Manager** | Erstellt und verwaltet Projekte, lädt Personen ein. Sieht alle Projekte des Teams und kann sich selbst zum Inhaber jedes Projekts machen |',
          '| **Mitglied** | Arbeitet in den Projekten, zu denen es hinzugefügt wurde |',
        ],
        `Sie wählen die Rolle beim Einladen und können sie später unter [Teammitglieder](${links.teamMembers}) ändern.`,
        '## Rollen im Projekt',
        'Eine Projektrolle legt fest, was eine Person dort darf: zum Beispiel Vorgänge bearbeiten, aber nicht die Einstellungen ändern. Neue Personen erhalten die Rolle **Member**. Damit können sie mit Vorgängen, Initiativen, Zyklen und Dokumenten arbeiten, aber nicht den Aufbau des Projekts ändern.',
        `Sie brauchen etwas anderes, zum Beispiel reinen Lesezugriff für einen Kunden? Erstellen Sie eine eigene Rolle unter [Projektrollen](${links.projectRoles}). Jedes Projekt des Teams kann sie verwenden.`,
        '## Wenn jemand geht',
        `Entfernen Sie die Person unter [Teammitglieder](${links.teamMembers}). Sie verliert den Zugriff auf alle Projekte des Teams. Ist sie auch Manager des Workspace, entfernen Sie sie zusätzlich unter **Manager** in den [Workspace-Einstellungen](${links.workspaceSettings}), sonst sieht sie die Projekte weiterhin. Ihre Vorgänge bleiben ihr zugewiesen, übergeben Sie diese also an jemand anderen.`,
      ],
    },
    agents: {
      title: 'Wie KI-Agenten arbeiten',
      content: [
        'Ein KI-Agent gehört zu einem Team und arbeitet in den Projekten, zu denen Sie ihn hinzufügen, genau wie eine Person.',
        '## Zwei Arten von Agenten',
        [
          `- **Intern** läuft hier, mit einem Modell Ihrer Wahl. Er braucht den Schlüssel eines KI-Anbieters, den Sie unter [Integrationen](${links.integrations}) hinzufügen.`,
          '- **Extern** läuft auf Ihrem eigenen Rechner oder Server, zum Beispiel Claude Code.',
        ],
        '## Was einen Agenten startet',
        [
          '- **Delegation:** Wählen Sie den Agenten als Delegierten eines Vorgangs.',
          '- **Erwähnung:** Schreiben Sie @ und seinen Namen in einen Kommentar zu einem Vorgang oder einer Seite.',
          '- **Chat:** Schreiben Sie ihm auf der Startseite oder in einem Projekt.',
          '- **Zeitplan:** Geben Sie ihm eine wiederkehrende Aufgabe, unter **Zeitpläne** im Menü des Projekts.',
          "- **Workflow** (in It's a Plan Pro): Mehrere Agenten arbeiten nacheinander, und jeder gibt sein Ergebnis an den nächsten weiter. Richten Sie ihn unter **Workflows** im Menü des Projekts ein.",
        ],
        '## Was ein Agent darf',
        'Die Grenzen setzt seine Rolle im Projekt, wie bei Personen. Zusätzlich können Sie ihm geben:',
        [
          `- [Werkzeuge](${links.agentTools}), um andere Dienste zu nutzen.`,
          `- [Fähigkeiten](${links.agentSkills}), für interne Agenten: Anweisungen, die Sie einmal schreiben und für mehrere Agenten einschalten.`,
        ],
        '## Arbeit und Kosten prüfen',
        [
          `- [Agentensitzungen](${links.agentRuns}) zeigt, was läuft, was wartet und was fehlgeschlagen ist. Dort können Sie eine Sitzung auch stoppen.`,
          `- [Nutzung](${links.agentUsage}) zeigt, wie viel die Agenten für Modelle ausgegeben haben.`,
        ],
      ],
    },
    setup: {
      title: 'Ein Projekt an Ihre Arbeit anpassen',
      content: [
        'Ein neues Projekt ist sofort einsatzbereit. Ändern Sie es, wenn Ihnen etwas fehlt. Alles dazu finden Sie in den **Projekteinstellungen**.',
        [
          '| Bereich | Wofür er da ist |',
          '| --- | --- |',
          '| **Allgemein** | Bereiche ausschalten, die Sie nicht brauchen, zum Beispiel Zyklen oder Notizen. Ihr Inhalt bleibt erhalten |',
          '| **Status** | Spalten des Boards umbenennen oder eigene hinzufügen, zum Beispiel Review |',
          '| **Vorgangstypen** | Verschiedene Arten von Arbeit trennen, zum Beispiel Fehler und neue Funktionen |',
          '| **Labels** | Vorgänge nach Thema markieren, um sie zu filtern |',
          '| **Benutzerdefinierte Felder** | Eigene Daten am Vorgang festhalten, zum Beispiel Kunde oder Budget |',
          '| **Vorgangsvorlagen** | Ähnliche Vorgänge mit einem vorbereiteten Text beginnen |',
          '| **Aktionen** | Mehrere Eigenschaften eines Vorgangs mit einem Klick ändern |',
        ],
        '## Klein anfangen',
        'Arbeiten Sie die erste Woche mit den Standardspalten und zwei oder drei Labels. Jedes zusätzliche Feld muss jemand ausfüllen.',
      ],
    },
    instance: {
      title: 'Einstellungen der ganzen Instanz',
      content: [
        'Sie haben das erste Konto erstellt und sind deshalb der Instanzinhaber. Nur Sie können diese Einstellungen öffnen: Klicken Sie auf das Schild-Symbol unten links.',
        [
          '| Bereich | Was Sie dort festlegen |',
          '| --- | --- |',
          `| [Authentifizierung](${links.authentication}) | Wer sich registrieren kann und wie man sich anmeldet |`,
          `| [Authentifizierungsanbieter](${links.authProvider}) | Anmeldung mit Google oder Single Sign-on |`,
          `| [E-Mail-Anbieter](${links.emailProvider}) | Wie E-Mails zum Zurücksetzen des Passworts und Einladungen versendet werden |`,
          `| [Benutzer](${links.users}) | Alle Konten: prüfen, worauf jemand Zugriff hat, oder ein Konto löschen |`,
          `| [Systemrollen](${links.systemRoles}) | Die Projektrollen, die jedes Team erhält |`,
          `| [Speicher](${links.storage}) | Wie groß Dateien sein dürfen und wie viel Platz ein Projekt erhält |`,
          `| [Allgemein](${links.instanceGeneral}) | Öffentliche Links, API-Zugriff und Limits für KI-Agenten |`,
        ],
        '## Das zuerst',
        [
          '1. Legen Sie fest, wer sich registrieren kann, wenn die Website im Internet erreichbar ist.',
          '2. Richten Sie E-Mail ein. Ohne sie kann niemand ein vergessenes Passwort zurücksetzen.',
        ],
      ],
    },
    hosting: {
      title: 'Eigener Server oder Cloud',
      content: [
        "Sie können It's a Plan auf Ihrem eigenen Server betreiben, oder wir betreiben es für Sie in It's a Plan Cloud. Die App ist in beiden Fällen dieselbe. Der Unterschied ist, wer sich darum kümmert.",
        [
          '|  | Eigener Server | Cloud |',
          '| --- | --- | --- |',
          '| **Server** | Sie richten ihn ein und bezahlen ihn | Wir betreiben ihn |',
          '| **Updates** | Sie installieren sie | Wir installieren sie |',
          '| **Backups** | Regelmäßige richten Sie ein. Zusätzlich wird eine Kopie der Datenbank gespeichert, bevor ein Update sie ändert | Wir erstellen sie täglich |',
          '| **Adresse** | Ihre eigene Domain | Eine Adresse wie acme.itsaplan.cloud |',
          '| **Wo die Daten liegen** | Auf Ihrem Server | In einer eigenen Datenbank auf Servern in der EU |',
          '| **Personen** | Unbegrenzt | Unbegrenzt |',
          '| **Speicherplatz und Agentensitzungen** | So viel Ihr Server schafft | Je nach Tarif |',
          '| **Preis** | Die Community-Edition ist kostenlos. Team und Pro sind kostenpflichtig, ein Preis für die ganze Instanz | Bezahlung pro Workspace, eine Team- oder Pro-Lizenz ist enthalten |',
        ],
        'KI-Agenten nutzen in beiden Fällen Ihre eigenen Schlüssel, und Sie bezahlen den KI-Anbieter direkt.',
        '## Was Sie wählen sollten',
        [
          '- **Eigener Server**, wenn sich jemand im Team darum kümmern kann oder Ihre Daten bei Ihnen bleiben müssen.',
          '- **Cloud**, wenn Sie sich nicht mit Servern, Updates und Backups befassen möchten.',
        ],
        'Aktuelle Preise: [Cloud](https://itsaplan.dev/cloud), [Team und Pro für den eigenen Server](https://itsaplan.dev/pro).',
      ],
    },
  }),
};
