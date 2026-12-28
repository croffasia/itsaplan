import type { EmailLocaleTexts } from '../types';

const INVITE_NEXT =
  'Abra o convite para entrar ou criar uma conta. Se você não esperava este convite, pode ignorar este e-mail.';

const DONE = 'Você não precisa mais decidir.';

export const ptBR: EmailLocaleTexts = {
  linkHint: 'Ou abra este link:',
  words: {
    someone: 'Alguém',
    untitled: 'Sem título',
    owner: 'dono',
    manager: 'gerente',
    member: 'membro',
    due: 'Vencimento: {date}',
    more: '{names} e mais {count}',
  },
  notices: {
    assigned: {
      head: '{actor} atribuiu uma issue a você',
      subject: 'Atribuída a você: {ref} {title}',
      button: 'Abrir a issue',
      detail: '{due}',
    },
    mentioned: {
      head: '{actor} mencionou você em uma issue',
      subject: 'Mencionaram você: {ref} {title}',
      button: 'Abrir a issue',
    },
    commentMentioned: {
      head: '{actor} mencionou você em um comentário',
      subject: 'Mencionaram você: {ref} {title}',
      button: 'Responder',
    },
    commented: {
      head: '{actor} comentou em uma issue que você acompanha',
      subject: 'Novo comentário: {ref} {title}',
      button: 'Abrir o comentário',
    },
    stateChanged: {
      head: '{actor} moveu uma issue de {from} para {to}',
      subject: 'Movida para {to}: {ref} {title}',
      button: 'Abrir a issue',
    },
    reacted: {
      head: '{emoji} {actor} reagiu ao seu comentário',
      subject: 'Reação ao seu comentário: {ref} {title}',
      button: 'Abrir o comentário',
    },
    documentMentioned: {
      head: '{actor} mencionou você em uma página',
      subject: 'Mencionaram você: {document}',
      button: 'Abrir a página',
    },
    documentCommentMentioned: {
      head: '{actor} mencionou você em um comentário de uma página',
      subject: 'Mencionaram você: {document}',
      button: 'Responder',
    },
    approvalReceived: {
      head: '{agent} precisa da sua aprovação',
      subject: 'Precisa da sua aprovação: {title}',
      button: 'Aprovar ou recusar',
    },
    approvalAssigned: {
      head: '{actor} passou para você uma solicitação de {agent}',
      subject: 'Precisa da sua aprovação: {title}',
      button: 'Aprovar ou recusar',
    },
    approvalApproved: {
      head: '{actor} aprovou uma solicitação de {agent}',
      subject: 'Aprovada: {title}',
      button: 'Abrir a solicitação',
      note: DONE,
    },
    approvalRejected: {
      head: '{actor} recusou uma solicitação de {agent}',
      subject: 'Recusada: {title}',
      button: 'Abrir a solicitação',
      note: DONE,
    },
    approvalCanceled: {
      head: '{agent} não precisa mais da sua aprovação',
      subject: 'Não é mais necessária: {title}',
      button: 'Abrir a solicitação',
    },
    approvalPassedOn: {
      head: '{person} agora decide sobre uma solicitação de {agent}',
      subject: 'Passada para {person}: {title}',
      button: 'Abrir as solicitações',
      note: DONE,
    },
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
    test: {
      subject: 'Teste de e-mail do {site_name}',
      body: 'Se você consegue ler isto, o e-mail do {site_name} está funcionando.',
      button: '',
    },
  },
};
