import type { EmailLocaleTexts } from '../types';

const INVITE_NEXT =
  'Відкрийте запрошення, щоб увійти або створити обліковий запис. Якщо ви не чекали цього запрошення, просто проігноруйте лист.';

export const uk: EmailLocaleTexts = {
  linkHint: 'Або відкрийте посилання:',
  words: {
    someone: 'Хтось',
    untitled: 'Без назви',
    owner: 'власник',
    manager: 'менеджер',
    member: 'учасник',
  },
  events: {
    assigned: '{actor} призначив(ла) задачу вам',
    mentioned: '{actor} згадав(ла) вас',
    commented: '{actor} залишив(ла) коментар',
    stateChanged: '{actor} змінив(ла) статус з {from} на {to}',
    stateChangedPlain: '{actor} змінив(ла) статус',
    reacted: '{actor}: реакція {emoji} на ваш коментар',
    requestReceived: 'Нова заявка. Відправник: {actor}',
    requestAssigned: '{actor} призначив(ла) заявку вам',
    requestDecided: '{actor} прийняв(ла) рішення щодо заявки',
  },
  templates: {
    reset: {
      subject: 'Скидання пароля',
      body: 'Перейдіть за посиланням нижче, щоб задати новий пароль. Якщо ви не запитували скидання, просто проігноруйте цей лист.',
      button: 'Задати новий пароль',
    },
    verify: {
      subject: 'Підтвердіть адресу пошти',
      body: 'Перейдіть за посиланням нижче, щоб підтвердити цю адресу й завершити реєстрацію.',
      button: 'Підтвердити адресу',
    },
    magic: {
      subject: 'Посилання для входу',
      body: 'Перейдіть за посиланням нижче, щоб увійти. Посилання працює один раз і скоро перестане діяти.',
      button: 'Увійти',
    },
    inviteProject: {
      subject: 'Запрошення до {project} в {site_name}',
      body: `{inviter} запрошує вас до проєкту {project} з роллю {role}.\n\n${INVITE_NEXT}`,
      button: 'Відкрити запрошення',
    },
    inviteTeam: {
      subject: 'Запрошення до команди {team} в {site_name}',
      body: `{inviter} запрошує вас до команди {team} з роллю {role}.\n\n${INVITE_NEXT}`,
      button: 'Відкрити запрошення',
    },
    joinRequested: {
      subject: '{requester} просить додати до {workspace}',
      body: '{requester} просить додати до воркспейсу {workspace} в {site_name}.\n\nДодайте людину до проєкту або відхиліть запит у вхідних.',
      button: 'Відкрити запит',
    },
    joinAccepted: {
      subject: 'Вас додали до {workspace}',
      body: '{actor}: ваш запит на вступ до воркспейсу {workspace} прийнято. Вас додали до проєкту {project} з роллю {role}.',
      button: 'Відкрити проєкт',
    },
    assigned: {
      subject: '{ref}: призначено вам',
      body: '{actor}: вас призначено виконавцем цієї задачі.\n\n{ref}: {title}',
      button: 'Відкрити задачу',
    },
    mentioned: {
      subject: '{ref}: вас згадали',
      body: '{actor}: вас згадали в цій задачі.\n\n{ref}: {title}',
      button: 'Відкрити задачу',
    },
    commented: {
      subject: '{ref}: новий коментар',
      body: '{actor}: новий коментар до цієї задачі.\n\n{ref}: {title}',
      button: 'Відкрити коментар',
    },
    stateChanged: {
      subject: '{ref}: статус змінено на «{to}»',
      body: '{actor}: статус задачі змінено з «{from}» на «{to}».\n\n{ref}: {title}',
      button: 'Відкрити задачу',
    },
    reacted: {
      subject: '{ref}: {actor} — реакція на ваш коментар',
      body: '{actor}: реакція {emoji} на ваш коментар.\n\n{ref}: {title}',
      button: 'Відкрити коментар',
    },
    documentMentioned: {
      subject: '{document}: вас згадали',
      body: '{actor}: вас згадали в цьому документі.\n\n{document}',
      button: 'Відкрити документ',
    },
    documentCommentMentioned: {
      subject: '{document}: вас згадали',
      body: '{actor}: вас згадали в коментарі до цього документа.\n\n{document}',
      button: 'Відкрити документ',
    },
    memberRequestReceived: {
      subject: 'Нова заявка: {title}',
      body: 'Відправник: {actor}.\n\n{title}',
      button: 'Відкрити заявку',
    },
    memberRequestAssigned: {
      subject: 'Призначено вам: {title}',
      body: '{actor}: вас призначено відповідальним за цю заявку.\n\n{title}',
      button: 'Відкрити заявку',
    },
    memberRequestDecided: {
      subject: 'Рішення щодо заявки: {title}',
      body: '{actor}: ухвалено рішення щодо цієї заявки.\n\n{title}',
      button: 'Відкрити заявку',
    },
    test: {
      subject: 'Перевірка пошти {site_name}',
      body: 'Якщо ви це читаєте, пошта з {site_name} працює.',
      button: '',
    },
  },
};
