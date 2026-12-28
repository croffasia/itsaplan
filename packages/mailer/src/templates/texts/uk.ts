import type { EmailLocaleTexts } from '../types';

const INVITE_NEXT =
  'Відкрийте запрошення, щоб увійти або створити обліковий запис. Якщо ви не чекали цього запрошення, просто проігноруйте лист.';

const DONE = 'Вирішувати вам більше не потрібно.';

export const uk: EmailLocaleTexts = {
  linkHint: 'Або відкрийте посилання:',
  words: {
    someone: 'Хтось',
    untitled: 'Без назви',
    owner: 'власник',
    manager: 'менеджер',
    member: 'учасник',
    due: 'Дедлайн: {date}',
    more: '{names} і ще {count}',
  },
  notices: {
    assigned: {
      head: '{actor} призначив(ла) вам задачу',
      subject: 'Призначено вам: {ref} {title}',
      button: 'Відкрити задачу',
      detail: '{due}',
    },
    mentioned: {
      head: '{actor} згадав(ла) вас у задачі',
      subject: 'Вас згадали: {ref} {title}',
      button: 'Відкрити задачу',
    },
    commentMentioned: {
      head: '{actor} згадав(ла) вас у коментарі',
      subject: 'Вас згадали: {ref} {title}',
      button: 'Відповісти',
    },
    commented: {
      head: '{actor} залишив(ла) коментар до задачі, за якою ви стежите',
      subject: 'Новий коментар: {ref} {title}',
      button: 'Відкрити коментар',
    },
    stateChanged: {
      head: '{actor} змінив(ла) статус задачі з «{from}» на «{to}»',
      subject: 'Новий статус «{to}»: {ref} {title}',
      button: 'Відкрити задачу',
    },
    reacted: {
      head: '{emoji} {actor} відреагував(ла) на ваш коментар',
      subject: 'Реакція на ваш коментар: {ref} {title}',
      button: 'Відкрити коментар',
    },
    documentMentioned: {
      head: '{actor} згадав(ла) вас на сторінці',
      subject: 'Вас згадали: {document}',
      button: 'Відкрити сторінку',
    },
    documentCommentMentioned: {
      head: '{actor} згадав(ла) вас у коментарі до сторінки',
      subject: 'Вас згадали: {document}',
      button: 'Відповісти',
    },
    approvalReceived: {
      head: '{agent} чекає на ваше підтвердження',
      subject: 'Потрібне ваше підтвердження: {title}',
      button: 'Підтвердити або відхилити',
    },
    approvalAssigned: {
      head: '{actor} передав(ла) вам заявку від {agent}',
      subject: 'Потрібне ваше підтвердження: {title}',
      button: 'Підтвердити або відхилити',
    },
    approvalApproved: {
      head: '{actor} підтвердив(ла) заявку від {agent}',
      subject: 'Підтверджено: {title}',
      button: 'Відкрити заявку',
      note: DONE,
    },
    approvalRejected: {
      head: '{actor} відхилив(ла) заявку від {agent}',
      subject: 'Відхилено: {title}',
      button: 'Відкрити заявку',
      note: DONE,
    },
    approvalCanceled: {
      head: '{agent} більше не чекає на ваше підтвердження',
      subject: 'Підтвердження більше не потрібне: {title}',
      button: 'Відкрити заявку',
    },
    approvalPassedOn: {
      head: '{person} тепер приймає рішення щодо заявки від {agent}',
      subject: 'Передано, вирішує {person}: {title}',
      button: 'Відкрити заявки',
      note: DONE,
    },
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
    test: {
      subject: 'Перевірка пошти {site_name}',
      body: 'Якщо ви це читаєте, пошта з {site_name} працює.',
      button: '',
    },
  },
};
