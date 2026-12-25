import type { EmailLocaleTexts } from '../types';

const INVITE_NEXT =
  "Ouvrez l'invitation pour vous connecter ou créer un compte. Si vous n'attendiez pas cette invitation, vous pouvez ignorer cet e-mail.";

const DONE = "Vous n'avez plus à décider.";

export const fr: EmailLocaleTexts = {
  linkHint: 'Ou ouvrez ce lien :',
  words: {
    someone: "Quelqu'un",
    untitled: 'Sans titre',
    owner: 'propriétaire',
    manager: 'gestionnaire',
    member: 'membre',
    due: 'Échéance : {date}',
    more: '{names} et {count} de plus',
  },
  notices: {
    assigned: {
      head: '{actor} vous a assigné un ticket',
      subject: 'Ticket assigné : {ref} {title}',
      button: 'Ouvrir le ticket',
      detail: '{due}',
    },
    mentioned: {
      head: '{actor} vous a mentionné dans un ticket',
      subject: 'Vous avez été mentionné : {ref} {title}',
      button: 'Ouvrir le ticket',
    },
    commentMentioned: {
      head: '{actor} vous a mentionné dans un commentaire',
      subject: 'Vous avez été mentionné : {ref} {title}',
      button: 'Répondre',
    },
    commented: {
      head: '{actor} a commenté un ticket que vous suivez',
      subject: 'Nouveau commentaire : {ref} {title}',
      button: 'Ouvrir le commentaire',
    },
    stateChanged: {
      head: '{actor} a fait passer un ticket de {from} à {to}',
      subject: 'Passé à {to} : {ref} {title}',
      button: 'Ouvrir le ticket',
    },
    reacted: {
      head: '{emoji} {actor} a réagi à votre commentaire',
      subject: 'Réaction à votre commentaire : {ref} {title}',
      button: 'Ouvrir le commentaire',
    },
    documentMentioned: {
      head: '{actor} vous a mentionné dans une page',
      subject: 'Vous avez été mentionné : {document}',
      button: 'Ouvrir la page',
    },
    documentCommentMentioned: {
      head: '{actor} vous a mentionné dans un commentaire de page',
      subject: 'Vous avez été mentionné : {document}',
      button: 'Répondre',
    },
    approvalReceived: {
      head: '{agent} a besoin de votre approbation',
      subject: 'Votre approbation est requise : {title}',
      button: 'Approuver ou refuser',
    },
    approvalAssigned: {
      head: '{actor} vous a transmis une demande de {agent}',
      subject: 'Votre approbation est requise : {title}',
      button: 'Approuver ou refuser',
    },
    approvalApproved: {
      head: '{actor} a approuvé une demande de {agent}',
      subject: 'Approuvée : {title}',
      button: 'Ouvrir la demande',
      note: DONE,
    },
    approvalRejected: {
      head: '{actor} a refusé une demande de {agent}',
      subject: 'Refusée : {title}',
      button: 'Ouvrir la demande',
      note: DONE,
    },
    approvalCanceled: {
      head: "{agent} n'a plus besoin de votre approbation",
      subject: 'Plus nécessaire : {title}',
      button: 'Ouvrir la demande',
    },
    approvalPassedOn: {
      head: "{person} décide désormais d'une demande de {agent}",
      subject: 'Transmise à {person} : {title}',
      button: 'Ouvrir les demandes',
      note: DONE,
    },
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
    test: {
      subject: "Test d'e-mail {site_name}",
      body: "Si vous lisez ceci, l'envoi d'e-mails depuis {site_name} fonctionne.",
      button: '',
    },
  },
};
