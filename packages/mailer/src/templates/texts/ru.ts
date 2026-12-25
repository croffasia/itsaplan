import type { EmailLocaleTexts } from '../types';

const INVITE_NEXT =
  'Откройте приглашение, чтобы войти или создать аккаунт. Если вы не ждали этого приглашения, просто проигнорируйте письмо.';

const DONE = 'Решать вам больше не нужно.';

export const ru: EmailLocaleTexts = {
  linkHint: 'Или откройте ссылку:',
  words: {
    someone: 'Кто-то',
    untitled: 'Без названия',
    owner: 'владелец',
    manager: 'менеджер',
    member: 'участник',
    due: 'Дедлайн: {date}',
    more: '{names} и ещё {count}',
  },
  notices: {
    assigned: {
      head: '{actor} назначил(а) вам задачу',
      subject: 'Назначено вам: {ref} {title}',
      button: 'Открыть задачу',
      detail: '{due}',
    },
    mentioned: {
      head: '{actor} упомянул(а) вас в задаче',
      subject: 'Вас упомянули: {ref} {title}',
      button: 'Открыть задачу',
    },
    commentMentioned: {
      head: '{actor} упомянул(а) вас в комментарии',
      subject: 'Вас упомянули: {ref} {title}',
      button: 'Ответить',
    },
    commented: {
      head: '{actor} оставил(а) комментарий к задаче, за которой вы следите',
      subject: 'Новый комментарий: {ref} {title}',
      button: 'Открыть комментарий',
    },
    stateChanged: {
      head: '{actor} изменил(а) статус задачи с «{from}» на «{to}»',
      subject: 'Новый статус «{to}»: {ref} {title}',
      button: 'Открыть задачу',
    },
    reacted: {
      head: '{emoji} {actor} отреагировал(а) на ваш комментарий',
      subject: 'Реакция на ваш комментарий: {ref} {title}',
      button: 'Открыть комментарий',
    },
    documentMentioned: {
      head: '{actor} упомянул(а) вас на странице',
      subject: 'Вас упомянули: {document}',
      button: 'Открыть страницу',
    },
    documentCommentMentioned: {
      head: '{actor} упомянул(а) вас в комментарии к странице',
      subject: 'Вас упомянули: {document}',
      button: 'Ответить',
    },
    approvalReceived: {
      head: '{agent} ждёт вашего подтверждения',
      subject: 'Нужно ваше подтверждение: {title}',
      button: 'Подтвердить или отклонить',
    },
    approvalAssigned: {
      head: '{actor} передал(а) вам заявку от {agent}',
      subject: 'Нужно ваше подтверждение: {title}',
      button: 'Подтвердить или отклонить',
    },
    approvalApproved: {
      head: '{actor} подтвердил(а) заявку от {agent}',
      subject: 'Подтверждено: {title}',
      button: 'Открыть заявку',
      note: DONE,
    },
    approvalRejected: {
      head: '{actor} отклонил(а) заявку от {agent}',
      subject: 'Отклонено: {title}',
      button: 'Открыть заявку',
      note: DONE,
    },
    approvalCanceled: {
      head: '{agent} больше не ждёт вашего подтверждения',
      subject: 'Подтверждение больше не нужно: {title}',
      button: 'Открыть заявку',
    },
    approvalPassedOn: {
      head: '{person} теперь принимает решение по заявке от {agent}',
      subject: 'Передано, решает {person}: {title}',
      button: 'Открыть заявки',
      note: DONE,
    },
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
    test: {
      subject: 'Проверка почты {site_name}',
      body: 'Если вы это читаете, почта из {site_name} работает.',
      button: '',
    },
  },
};
