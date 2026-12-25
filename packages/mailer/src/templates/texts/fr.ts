import type { EmailLocaleTexts } from '../types';

const INVITE_NEXT =
  "Ouvrez l'invitation pour vous connecter ou créer un compte. Si vous n'attendiez pas cette invitation, vous pouvez ignorer cet e-mail.";

export const fr: EmailLocaleTexts = {
  linkHint: 'Ou ouvrez ce lien :',
  words: {
    someone: "Quelqu'un",
    untitled: 'Sans titre',
    owner: 'propriétaire',
    manager: 'gestionnaire',
    member: 'membre',
  },
  events: {
    assigned: '{actor} vous a assigné le ticket',
    mentioned: '{actor} vous a mentionné',
    commented: '{actor} a commenté',
    stateChanged: "{actor} a fait passer l'état de {from} à {to}",
    stateChangedPlain: "{actor} a changé l'état",
    reacted: '{actor} a réagi à votre commentaire avec {emoji}',
    requestReceived: 'Nouvelle demande de {actor}',
    requestAssigned: '{actor} vous a assigné la demande',
    requestDecided: '{actor} a pris une décision sur la demande',
  },
  templates: {
    reset: {
      subject: 'Réinitialisez votre mot de passe',
      body: "Utilisez le lien ci-dessous pour définir un nouveau mot de passe. Ignorez cet e-mail si vous n'en êtes pas à l'origine.",
      button: 'Définir un nouveau mot de passe',
    },
    verify: {
      subject: 'Confirmez votre adresse e-mail',
      body: "Utilisez le lien ci-dessous pour confirmer cette adresse et terminer l'inscription.",
      button: "Confirmer l'adresse",
    },
    magic: {
      subject: 'Votre lien de connexion',
      body: "Utilisez le lien ci-dessous pour vous connecter. Il ne fonctionne qu'une fois et expire rapidement.",
      button: 'Se connecter',
    },
    inviteProject: {
      subject: 'Vous êtes invité à {project} sur {site_name}',
      body: `{inviter} vous invite à rejoindre {project} avec le rôle {role}.\n\n${INVITE_NEXT}`,
      button: "Ouvrir l'invitation",
    },
    inviteTeam: {
      subject: 'Vous êtes invité à {team} sur {site_name}',
      body: `{inviter} vous invite à rejoindre l'équipe {team} avec le rôle {role}.\n\n${INVITE_NEXT}`,
      button: "Ouvrir l'invitation",
    },
    joinRequested: {
      subject: '{requester} demande à rejoindre {workspace}',
      body: "{requester} demande à rejoindre l'espace de travail {workspace} sur {site_name}.\n\nAjoutez cette personne à un projet ou refusez la demande dans votre boîte de réception.",
      button: 'Ouvrir la demande',
    },
    joinAccepted: {
      subject: "Votre demande d'accès à {workspace} est acceptée",
      body: "{actor} a accepté votre demande d'accès à l'espace de travail {workspace} et vous a ajouté au projet {project} avec le rôle {role}.",
      button: 'Ouvrir le projet',
    },
    assigned: {
      subject: '{ref} : vous a été assigné',
      body: '{actor} vous a assigné ce ticket.\n\n{ref} : {title}',
      button: 'Ouvrir le ticket',
    },
    mentioned: {
      subject: '{ref} : vous avez été mentionné',
      body: '{actor} vous a mentionné sur ce ticket.\n\n{ref} : {title}',
      button: 'Ouvrir le ticket',
    },
    commented: {
      subject: '{ref} : nouveau commentaire',
      body: '{actor} a commenté ce ticket.\n\n{ref} : {title}',
      button: 'Ouvrir le commentaire',
    },
    stateChanged: {
      subject: '{ref} : état passé à {to}',
      body: "{actor} a fait passer l'état de ce ticket de {from} à {to}.\n\n{ref} : {title}",
      button: 'Ouvrir le ticket',
    },
    reacted: {
      subject: '{ref} : {actor} a réagi à votre commentaire',
      body: '{actor} a réagi à votre commentaire avec {emoji}.\n\n{ref} : {title}',
      button: 'Ouvrir le commentaire',
    },
    documentMentioned: {
      subject: '{document} : vous avez été mentionné',
      body: '{actor} vous a mentionné dans ce document.\n\n{document}',
      button: 'Ouvrir le document',
    },
    documentCommentMentioned: {
      subject: '{document} : vous avez été mentionné',
      body: '{actor} vous a mentionné dans un commentaire sur ce document.\n\n{document}',
      button: 'Ouvrir le document',
    },
    memberRequestReceived: {
      subject: 'Nouvelle demande : {title}',
      body: '{actor} a envoyé une demande.\n\n{title}',
      button: 'Ouvrir la demande',
    },
    memberRequestAssigned: {
      subject: 'Vous a été assignée : {title}',
      body: '{actor} vous a assigné cette demande.\n\n{title}',
      button: 'Ouvrir la demande',
    },
    memberRequestDecided: {
      subject: 'Décision sur la demande : {title}',
      body: '{actor} a pris une décision sur cette demande.\n\n{title}',
      button: 'Ouvrir la demande',
    },
    test: {
      subject: "Test d'e-mail {site_name}",
      body: "Si vous lisez ceci, l'envoi d'e-mails depuis {site_name} fonctionne.",
      button: '',
    },
  },
};
