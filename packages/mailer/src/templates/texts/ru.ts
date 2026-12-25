import type { EmailLocaleTexts } from '../types';

const INVITE_NEXT =
  'Откройте приглашение, чтобы войти или создать аккаунт. Если вы не ждали этого приглашения, просто проигнорируйте письмо.';

export const ru: EmailLocaleTexts = {
  linkHint: 'Или откройте ссылку:',
  words: {
    someone: 'Кто-то',
    untitled: 'Без названия',
    owner: 'владелец',
    manager: 'менеджер',
    member: 'участник',
  },
  events: {
    assigned: '{actor} назначил(а) задачу вам',
    mentioned: '{actor} упомянул(а) вас',
    commented: '{actor} оставил(а) комментарий',
    stateChanged: '{actor} изменил(а) статус с {from} на {to}',
    stateChangedPlain: '{actor} изменил(а) статус',
    reacted: '{actor}: реакция {emoji} на ваш комментарий',
    requestReceived: 'Новая заявка. Отправитель: {actor}',
    requestAssigned: '{actor} назначил(а) заявку вам',
    requestDecided: '{actor} принял(а) решение по заявке',
  },
  templates: {
    reset: {
      subject: 'Сброс пароля',
      body: 'Перейдите по ссылке ниже, чтобы задать новый пароль. Если вы не запрашивали сброс, просто проигнорируйте это письмо.',
      button: 'Задать новый пароль',
    },
    verify: {
      subject: 'Подтвердите адрес почты',
      body: 'Перейдите по ссылке ниже, чтобы подтвердить этот адрес и завершить регистрацию.',
      button: 'Подтвердить адрес',
    },
    magic: {
      subject: 'Ссылка для входа',
      body: 'Перейдите по ссылке ниже, чтобы войти. Ссылка работает один раз и скоро перестанет действовать.',
      button: 'Войти',
    },
    inviteProject: {
      subject: 'Приглашение в {project} в {site_name}',
      body: `{inviter} приглашает вас в проект {project} с ролью {role}.\n\n${INVITE_NEXT}`,
      button: 'Открыть приглашение',
    },
    inviteTeam: {
      subject: 'Приглашение в команду {team} в {site_name}',
      body: `{inviter} приглашает вас в команду {team} с ролью {role}.\n\n${INVITE_NEXT}`,
      button: 'Открыть приглашение',
    },
    joinRequested: {
      subject: '{requester} просит добавить в {workspace}',
      body: '{requester} просит добавить в воркспейс {workspace} в {site_name}.\n\nДобавьте человека в проект или отклоните запрос во входящих.',
      button: 'Открыть запрос',
    },
    joinAccepted: {
      subject: 'Вас добавили в {workspace}',
      body: '{actor}: ваш запрос на вступление в воркспейс {workspace} принят. Вас добавили в проект {project} с ролью {role}.',
      button: 'Открыть проект',
    },
    assigned: {
      subject: '{ref}: назначена на вас',
      body: '{actor}: вы назначены исполнителем этой задачи.\n\n{ref}: {title}',
      button: 'Открыть задачу',
    },
    mentioned: {
      subject: '{ref}: вас упомянули',
      body: '{actor}: вас упомянули в этой задаче.\n\n{ref}: {title}',
      button: 'Открыть задачу',
    },
    commented: {
      subject: '{ref}: новый комментарий',
      body: '{actor}: новый комментарий к этой задаче.\n\n{ref}: {title}',
      button: 'Открыть комментарий',
    },
    stateChanged: {
      subject: '{ref}: статус изменён на «{to}»',
      body: '{actor}: статус задачи изменён с «{from}» на «{to}».\n\n{ref}: {title}',
      button: 'Открыть задачу',
    },
    reacted: {
      subject: '{ref}: {actor} — реакция на ваш комментарий',
      body: '{actor}: реакция {emoji} на ваш комментарий.\n\n{ref}: {title}',
      button: 'Открыть комментарий',
    },
    documentMentioned: {
      subject: '{document}: вас упомянули',
      body: '{actor}: вас упомянули в этом документе.\n\n{document}',
      button: 'Открыть документ',
    },
    documentCommentMentioned: {
      subject: '{document}: вас упомянули',
      body: '{actor}: вас упомянули в комментарии к этому документу.\n\n{document}',
      button: 'Открыть документ',
    },
    memberRequestReceived: {
      subject: 'Новая заявка: {title}',
      body: 'Отправитель: {actor}.\n\n{title}',
      button: 'Открыть заявку',
    },
    memberRequestAssigned: {
      subject: 'Назначено вам: {title}',
      body: '{actor}: вы назначены ответственным за эту заявку.\n\n{title}',
      button: 'Открыть заявку',
    },
    memberRequestDecided: {
      subject: 'Решение по заявке: {title}',
      body: '{actor}: принято решение по этой заявке.\n\n{title}',
      button: 'Открыть заявку',
    },
    test: {
      subject: 'Проверка почты {site_name}',
      body: 'Если вы это читаете, почта из {site_name} работает.',
      button: '',
    },
  },
};
