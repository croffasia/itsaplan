import type { EmailLocaleTexts } from '../types';

const INVITE_NEXT =
  "Apri l'invito per accedere o creare un account. Se non ti aspettavi questo invito, puoi ignorare questa email.";

const DONE = 'Non devi più decidere.';

export const it: EmailLocaleTexts = {
  linkHint: 'Oppure apri questo link:',
  words: {
    someone: 'Qualcuno',
    untitled: 'Senza titolo',
    owner: 'proprietario',
    manager: 'manager',
    member: 'membro',
    due: 'Scadenza: {date}',
    more: '{names} e altri {count}',
  },
  notices: {
    assigned: {
      head: '{actor} ti ha assegnato un issue',
      subject: 'Assegnato a te: {ref} {title}',
      button: "Apri l'issue",
      detail: '{due}',
    },
    mentioned: {
      head: '{actor} ti ha menzionato in un issue',
      subject: 'Ti hanno menzionato: {ref} {title}',
      button: "Apri l'issue",
    },
    commentMentioned: {
      head: '{actor} ti ha menzionato in un commento',
      subject: 'Ti hanno menzionato: {ref} {title}',
      button: 'Rispondi',
    },
    commented: {
      head: '{actor} ha commentato un issue che segui',
      subject: 'Nuovo commento: {ref} {title}',
      button: 'Apri il commento',
    },
    stateChanged: {
      head: '{actor} ha spostato un issue da {from} a {to}',
      subject: 'Spostato in {to}: {ref} {title}',
      button: "Apri l'issue",
    },
    reacted: {
      head: '{emoji} {actor} ha reagito al tuo commento',
      subject: 'Reazione al tuo commento: {ref} {title}',
      button: 'Apri il commento',
    },
    documentMentioned: {
      head: '{actor} ti ha menzionato in una pagina',
      subject: 'Ti hanno menzionato: {document}',
      button: 'Apri la pagina',
    },
    documentCommentMentioned: {
      head: '{actor} ti ha menzionato in un commento a una pagina',
      subject: 'Ti hanno menzionato: {document}',
      button: 'Rispondi',
    },
    approvalReceived: {
      head: '{agent} ha bisogno della tua approvazione',
      subject: 'Serve la tua approvazione: {title}',
      button: 'Approva o rifiuta',
    },
    approvalAssigned: {
      head: '{actor} ti ha passato una richiesta di {agent}',
      subject: 'Serve la tua approvazione: {title}',
      button: 'Approva o rifiuta',
    },
    approvalApproved: {
      head: '{actor} ha approvato una richiesta di {agent}',
      subject: 'Approvata: {title}',
      button: 'Apri la richiesta',
      note: DONE,
    },
    approvalRejected: {
      head: '{actor} ha rifiutato una richiesta di {agent}',
      subject: 'Rifiutata: {title}',
      button: 'Apri la richiesta',
      note: DONE,
    },
    approvalCanceled: {
      head: '{agent} non ha più bisogno della tua approvazione',
      subject: 'Non più necessaria: {title}',
      button: 'Apri la richiesta',
    },
    approvalPassedOn: {
      head: 'Ora è {person} a decidere su una richiesta di {agent}',
      subject: 'Passata a {person}: {title}',
      button: 'Apri le richieste',
      note: DONE,
    },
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
    test: {
      subject: '{site_name}: test email',
      body: 'Se stai leggendo questo, le email di {site_name} funzionano.',
      button: '',
    },
  },
};
