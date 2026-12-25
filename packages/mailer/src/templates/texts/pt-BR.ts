import type { EmailLocaleTexts } from '../types';

const INVITE_NEXT =
  'Abra o convite para entrar ou criar uma conta. Se você não esperava este convite, pode ignorar este e-mail.';

export const ptBR: EmailLocaleTexts = {
  linkHint: 'Ou abra este link:',
  words: {
    someone: 'Alguém',
    untitled: 'Sem título',
    owner: 'dono',
    manager: 'gerente',
    member: 'membro',
  },
  events: {
    assigned: '{actor} atribuiu a issue a você',
    mentioned: '{actor} mencionou você',
    commented: '{actor} comentou',
    stateChanged: '{actor} alterou o status de {from} para {to}',
    stateChangedPlain: '{actor} alterou o status',
    reacted: '{actor} reagiu ao seu comentário com {emoji}',
    requestReceived: 'Nova solicitação de {actor}',
    requestAssigned: '{actor} atribuiu a solicitação a você',
    requestDecided: '{actor} tomou uma decisão sobre a solicitação',
  },
  templates: {
    reset: {
      subject: 'Redefina sua senha',
      body: 'Use o link abaixo para definir uma nova senha. Ignore este e-mail se você não pediu isso.',
      button: 'Definir uma nova senha',
    },
    verify: {
      subject: 'Confirme seu endereço de e-mail',
      body: 'Use o link abaixo para confirmar este endereço e concluir o cadastro.',
      button: 'Confirmar o endereço',
    },
    magic: {
      subject: 'Seu link de login',
      body: 'Use o link abaixo para entrar. Ele funciona uma vez e expira em breve.',
      button: 'Entrar',
    },
    inviteProject: {
      subject: 'Você foi convidado para {project} no {site_name}',
      body: `{inviter} convidou você para entrar em {project} como {role}.\n\n${INVITE_NEXT}`,
      button: 'Abrir o convite',
    },
    inviteTeam: {
      subject: 'Você foi convidado para {team} no {site_name}',
      body: `{inviter} convidou você para entrar na equipe {team} como {role}.\n\n${INVITE_NEXT}`,
      button: 'Abrir o convite',
    },
    joinRequested: {
      subject: '{requester} pede para entrar em {workspace}',
      body: '{requester} pede para entrar no workspace {workspace} no {site_name}.\n\nAdicione a pessoa a um projeto ou recuse o pedido na sua caixa de entrada.',
      button: 'Abrir o pedido',
    },
    joinAccepted: {
      subject: 'Seu pedido para entrar em {workspace} foi aceito',
      body: '{actor} aceitou seu pedido para entrar no workspace {workspace} e adicionou você ao projeto {project} como {role}.',
      button: 'Abrir o projeto',
    },
    assigned: {
      subject: '{ref}: atribuída a você',
      body: '{actor} atribuiu esta issue a você.\n\n{ref}: {title}',
      button: 'Abrir a issue',
    },
    mentioned: {
      subject: '{ref}: você foi mencionado',
      body: '{actor} mencionou você nesta issue.\n\n{ref}: {title}',
      button: 'Abrir a issue',
    },
    commented: {
      subject: '{ref}: novo comentário',
      body: '{actor} comentou nesta issue.\n\n{ref}: {title}',
      button: 'Abrir o comentário',
    },
    stateChanged: {
      subject: '{ref}: status alterado para {to}',
      body: '{actor} alterou o status desta issue de {from} para {to}.\n\n{ref}: {title}',
      button: 'Abrir a issue',
    },
    reacted: {
      subject: '{ref}: {actor} reagiu ao seu comentário',
      body: '{actor} reagiu ao seu comentário com {emoji}.\n\n{ref}: {title}',
      button: 'Abrir o comentário',
    },
    documentMentioned: {
      subject: '{document}: você foi mencionado',
      body: '{actor} mencionou você neste documento.\n\n{document}',
      button: 'Abrir o documento',
    },
    documentCommentMentioned: {
      subject: '{document}: você foi mencionado',
      body: '{actor} mencionou você em um comentário neste documento.\n\n{document}',
      button: 'Abrir o documento',
    },
    memberRequestReceived: {
      subject: 'Nova solicitação: {title}',
      body: '{actor} enviou uma solicitação.\n\n{title}',
      button: 'Abrir a solicitação',
    },
    memberRequestAssigned: {
      subject: 'Atribuída a você: {title}',
      body: '{actor} atribuiu esta solicitação a você.\n\n{title}',
      button: 'Abrir a solicitação',
    },
    memberRequestDecided: {
      subject: 'Decisão sobre a solicitação: {title}',
      body: '{actor} tomou uma decisão sobre esta solicitação.\n\n{title}',
      button: 'Abrir a solicitação',
    },
    test: {
      subject: 'Teste de e-mail do {site_name}',
      body: 'Se você consegue ler isto, o e-mail do {site_name} está funcionando.',
      button: '',
    },
  },
};
