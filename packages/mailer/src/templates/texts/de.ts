import type { EmailLocaleTexts } from '../types';

const INVITE_NEXT =
  'Öffnen Sie die Einladung, um sich anzumelden oder ein Konto zu erstellen. Wenn Sie diese Einladung nicht erwartet haben, können Sie diese E-Mail ignorieren.';

const DONE = 'Sie müssen nicht mehr entscheiden.';

export const de: EmailLocaleTexts = {
  linkHint: 'Oder öffnen Sie diesen Link:',
  words: {
    someone: 'Jemand',
    untitled: 'Ohne Titel',
    owner: 'Inhaber',
    manager: 'Manager',
    member: 'Mitglied',
    due: 'Fällig am {date}',
    more: '{names} und {count} weitere',
  },
  notices: {
    assigned: {
      head: '{actor} hat Ihnen einen Vorgang zugewiesen',
      subject: 'Ihnen zugewiesen: {ref} {title}',
      button: 'Vorgang öffnen',
      detail: '{due}',
    },
    mentioned: {
      head: '{actor} hat Sie in einem Vorgang erwähnt',
      subject: 'Sie wurden erwähnt: {ref} {title}',
      button: 'Vorgang öffnen',
    },
    commentMentioned: {
      head: '{actor} hat Sie in einem Kommentar erwähnt',
      subject: 'Sie wurden erwähnt: {ref} {title}',
      button: 'Antworten',
    },
    commented: {
      head: '{actor} hat einen Vorgang kommentiert, den Sie beobachten',
      subject: 'Neuer Kommentar: {ref} {title}',
      button: 'Kommentar öffnen',
    },
    stateChanged: {
      head: '{actor} hat einen Vorgang von {from} nach {to} verschoben',
      subject: 'Verschoben nach {to}: {ref} {title}',
      button: 'Vorgang öffnen',
    },
    reacted: {
      head: '{emoji} {actor} hat auf Ihren Kommentar reagiert',
      subject: 'Reaktion auf Ihren Kommentar: {ref} {title}',
      button: 'Kommentar öffnen',
    },
    documentMentioned: {
      head: '{actor} hat Sie auf einer Seite erwähnt',
      subject: 'Sie wurden erwähnt: {document}',
      button: 'Seite öffnen',
    },
    documentCommentMentioned: {
      head: '{actor} hat Sie in einem Kommentar zu einer Seite erwähnt',
      subject: 'Sie wurden erwähnt: {document}',
      button: 'Antworten',
    },
    approvalReceived: {
      head: '{agent} braucht Ihre Freigabe',
      subject: 'Ihre Freigabe ist nötig: {title}',
      button: 'Freigeben oder ablehnen',
    },
    approvalAssigned: {
      head: '{actor} hat Ihnen eine Anfrage von {agent} übergeben',
      subject: 'Ihre Freigabe ist nötig: {title}',
      button: 'Freigeben oder ablehnen',
    },
    approvalApproved: {
      head: '{actor} hat eine Anfrage von {agent} freigegeben',
      subject: 'Freigegeben: {title}',
      button: 'Anfrage öffnen',
      note: DONE,
    },
    approvalRejected: {
      head: '{actor} hat eine Anfrage von {agent} abgelehnt',
      subject: 'Abgelehnt: {title}',
      button: 'Anfrage öffnen',
      note: DONE,
    },
    approvalCanceled: {
      head: '{agent} braucht Ihre Freigabe nicht mehr',
      subject: 'Nicht mehr nötig: {title}',
      button: 'Anfrage öffnen',
    },
    approvalPassedOn: {
      head: '{person} entscheidet jetzt über eine Anfrage von {agent}',
      subject: 'Übergeben an {person}: {title}',
      button: 'Anfragen öffnen',
      note: DONE,
    },
  },
  templates: {
    reset: {
      subject: 'Setzen Sie Ihr Passwort zurück',
      body: 'Über den Link unten legen Sie ein neues Passwort fest. Ignorieren Sie diese E-Mail, wenn Sie sie nicht angefordert haben.',
      button: 'Neues Passwort festlegen',
    },
    verify: {
      subject: 'Bestätigen Sie Ihre E-Mail-Adresse',
      body: 'Über den Link unten bestätigen Sie diese Adresse und schließen die Registrierung ab.',
      button: 'Adresse bestätigen',
    },
    magic: {
      subject: 'Ihr Anmeldelink',
      body: 'Über den Link unten melden Sie sich an. Er funktioniert einmal und läuft in Kürze ab.',
      button: 'Anmelden',
    },
    inviteProject: {
      subject: 'Sie wurden zu {project} auf {site_name} eingeladen',
      body: `{inviter} hat Sie eingeladen, {project} beizutreten. Ihre Rolle: {role}.\n\n${INVITE_NEXT}`,
      button: 'Einladung öffnen',
    },
    inviteTeam: {
      subject: 'Sie wurden zu {team} auf {site_name} eingeladen',
      body: `{inviter} hat Sie eingeladen, dem Team {team} beizutreten. Ihre Rolle: {role}.\n\n${INVITE_NEXT}`,
      button: 'Einladung öffnen',
    },
    joinRequested: {
      subject: '{requester} möchte {workspace} beitreten',
      body: '{requester} möchte dem Workspace {workspace} auf {site_name} beitreten.\n\nFügen Sie die Person einem Projekt hinzu oder lehnen Sie die Anfrage in Ihrem Posteingang ab.',
      button: 'Anfrage öffnen',
    },
    joinAccepted: {
      subject: 'Sie wurden zu {workspace} hinzugefügt',
      body: '{actor} hat Ihre Beitrittsanfrage für den Workspace {workspace} angenommen und Sie als {role} zum Projekt {project} hinzugefügt.',
      button: 'Projekt öffnen',
    },
    test: {
      subject: '{site_name}: E-Mail-Test',
      body: 'Wenn Sie diese Nachricht lesen können, funktioniert der E-Mail-Versand von {site_name}.',
      button: '',
    },
  },
};
