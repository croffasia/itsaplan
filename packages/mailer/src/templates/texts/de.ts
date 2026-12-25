import type { EmailLocaleTexts } from '../types';

const INVITE_NEXT =
  'Öffnen Sie die Einladung, um sich anzumelden oder ein Konto zu erstellen. Wenn Sie diese Einladung nicht erwartet haben, können Sie diese E-Mail ignorieren.';

export const de: EmailLocaleTexts = {
  linkHint: 'Oder öffnen Sie diesen Link:',
  words: {
    someone: 'Jemand',
    untitled: 'Ohne Titel',
    owner: 'Inhaber',
    manager: 'Manager',
    member: 'Mitglied',
  },
  events: {
    assigned: '{actor} hat Ihnen den Vorgang zugewiesen',
    mentioned: '{actor} hat Sie erwähnt',
    commented: '{actor} hat kommentiert',
    stateChanged: '{actor} hat den Status von {from} auf {to} geändert',
    stateChangedPlain: '{actor} hat den Status geändert',
    reacted: '{actor} hat mit {emoji} auf Ihren Kommentar reagiert',
    requestReceived: 'Neue Anfrage von {actor}',
    requestAssigned: '{actor} hat Ihnen die Anfrage zugewiesen',
    requestDecided: '{actor} hat über die Anfrage entschieden',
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
    assigned: {
      subject: '{ref}: Ihnen zugewiesen',
      body: '{actor} hat Ihnen diesen Vorgang zugewiesen.\n\n{ref}: {title}',
      button: 'Vorgang öffnen',
    },
    mentioned: {
      subject: '{ref}: Sie wurden erwähnt',
      body: '{actor} hat Sie in diesem Vorgang erwähnt.\n\n{ref}: {title}',
      button: 'Vorgang öffnen',
    },
    commented: {
      subject: '{ref}: neuer Kommentar',
      body: '{actor} hat diesen Vorgang kommentiert.\n\n{ref}: {title}',
      button: 'Kommentar öffnen',
    },
    stateChanged: {
      subject: '{ref}: Status geändert zu {to}',
      body: '{actor} hat den Status dieses Vorgangs von {from} zu {to} geändert.\n\n{ref}: {title}',
      button: 'Vorgang öffnen',
    },
    reacted: {
      subject: '{ref}: {actor} hat auf Ihren Kommentar reagiert',
      body: '{actor} hat mit {emoji} auf Ihren Kommentar reagiert.\n\n{ref}: {title}',
      button: 'Kommentar öffnen',
    },
    documentMentioned: {
      subject: '{document}: Sie wurden erwähnt',
      body: '{actor} hat Sie in diesem Dokument erwähnt.\n\n{document}',
      button: 'Dokument öffnen',
    },
    documentCommentMentioned: {
      subject: '{document}: Sie wurden erwähnt',
      body: '{actor} hat Sie in einem Kommentar zu diesem Dokument erwähnt.\n\n{document}',
      button: 'Dokument öffnen',
    },
    memberRequestReceived: {
      subject: 'Neue Anfrage: {title}',
      body: '{actor} hat eine Anfrage gesendet.\n\n{title}',
      button: 'Anfrage öffnen',
    },
    memberRequestAssigned: {
      subject: 'Ihnen zugewiesen: {title}',
      body: '{actor} hat Ihnen diese Anfrage zugewiesen.\n\n{title}',
      button: 'Anfrage öffnen',
    },
    memberRequestDecided: {
      subject: 'Entscheidung zur Anfrage: {title}',
      body: '{actor} hat über diese Anfrage entschieden.\n\n{title}',
      button: 'Anfrage öffnen',
    },
    test: {
      subject: '{site_name}: E-Mail-Test',
      body: 'Wenn Sie diese Nachricht lesen können, funktioniert der E-Mail-Versand von {site_name}.',
      button: '',
    },
  },
};
