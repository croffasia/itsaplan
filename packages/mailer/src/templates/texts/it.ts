import type { EmailLocaleTexts } from '../types';

const INVITE_NEXT =
  "Apri l'invito per accedere o creare un account. Se non ti aspettavi questo invito, puoi ignorare questa email.";

export const it: EmailLocaleTexts = {
  linkHint: 'Oppure apri questo link:',
  words: {
    someone: 'Qualcuno',
    untitled: 'Senza titolo',
    owner: 'proprietario',
    manager: 'manager',
    member: 'membro',
  },
  events: {
    assigned: "{actor} ti ha assegnato l'issue",
    mentioned: '{actor} ti ha menzionato',
    commented: '{actor} ha commentato',
    stateChanged: '{actor} ha cambiato lo stato da {from} a {to}',
    stateChangedPlain: '{actor} ha cambiato lo stato',
    reacted: '{actor} ha reagito al tuo commento con {emoji}',
    requestReceived: 'Nuova richiesta da {actor}',
    requestAssigned: '{actor} ti ha assegnato la richiesta',
    requestDecided: '{actor} ha preso una decisione sulla richiesta',
  },
  templates: {
    reset: {
      subject: 'Reimposta la tua password',
      body: "Usa il link qui sotto per impostare una nuova password. Ignora questa email se non l'hai richiesta.",
      button: 'Imposta una nuova password',
    },
    verify: {
      subject: 'Conferma il tuo indirizzo email',
      body: 'Usa il link qui sotto per confermare questo indirizzo e completare la registrazione.',
      button: "Conferma l'indirizzo",
    },
    magic: {
      subject: 'Il tuo link di accesso',
      body: 'Usa il link qui sotto per accedere. È valido una volta sola e scade a breve.',
      button: 'Accedi',
    },
    inviteProject: {
      subject: 'Sei stato invitato in {project} su {site_name}',
      body: `{inviter} ti ha invitato a unirti a {project} come {role}.\n\n${INVITE_NEXT}`,
      button: "Apri l'invito",
    },
    inviteTeam: {
      subject: 'Sei stato invitato in {team} su {site_name}',
      body: `{inviter} ti ha invitato a unirti al team {team} come {role}.\n\n${INVITE_NEXT}`,
      button: "Apri l'invito",
    },
    joinRequested: {
      subject: '{requester} chiede di entrare in {workspace}',
      body: '{requester} chiede di entrare nel workspace {workspace} su {site_name}.\n\nAggiungi questa persona a un progetto o rifiuta la richiesta nella posta in arrivo.',
      button: 'Apri la richiesta',
    },
    joinAccepted: {
      subject: 'La tua richiesta di accesso a {workspace} è stata accettata',
      body: '{actor} ha accettato la tua richiesta di entrare nel workspace {workspace} e ti ha aggiunto al progetto {project} come {role}.',
      button: 'Apri il progetto',
    },
    assigned: {
      subject: '{ref}: assegnato a te',
      body: '{actor} ha assegnato questo issue a te.\n\n{ref}: {title}',
      button: "Apri l'issue",
    },
    mentioned: {
      subject: '{ref}: sei stato menzionato',
      body: '{actor} ti ha menzionato in questo issue.\n\n{ref}: {title}',
      button: "Apri l'issue",
    },
    commented: {
      subject: '{ref}: nuovo commento',
      body: '{actor} ha commentato questo issue.\n\n{ref}: {title}',
      button: 'Apri il commento',
    },
    stateChanged: {
      subject: '{ref}: stato cambiato in {to}',
      body: '{actor} ha cambiato lo stato di questo issue da {from} a {to}.\n\n{ref}: {title}',
      button: "Apri l'issue",
    },
    reacted: {
      subject: '{ref}: {actor} ha reagito al tuo commento',
      body: '{actor} ha reagito al tuo commento con {emoji}.\n\n{ref}: {title}',
      button: 'Apri il commento',
    },
    documentMentioned: {
      subject: '{document}: sei stato menzionato',
      body: '{actor} ti ha menzionato in questo documento.\n\n{document}',
      button: 'Apri il documento',
    },
    documentCommentMentioned: {
      subject: '{document}: sei stato menzionato',
      body: '{actor} ti ha menzionato in un commento di questo documento.\n\n{document}',
      button: 'Apri il documento',
    },
    memberRequestReceived: {
      subject: 'Nuova richiesta: {title}',
      body: '{actor} ha inviato una richiesta.\n\n{title}',
      button: 'Apri la richiesta',
    },
    memberRequestAssigned: {
      subject: 'Assegnata a te: {title}',
      body: '{actor} ti ha assegnato questa richiesta.\n\n{title}',
      button: 'Apri la richiesta',
    },
    memberRequestDecided: {
      subject: 'Decisione sulla richiesta: {title}',
      body: '{actor} ha preso una decisione su questa richiesta.\n\n{title}',
      button: 'Apri la richiesta',
    },
    test: {
      subject: '{site_name}: test email',
      body: 'Se stai leggendo questo, le email di {site_name} funzionano.',
      button: '',
    },
  },
};
