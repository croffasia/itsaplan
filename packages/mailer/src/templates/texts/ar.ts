import type { EmailLocaleTexts } from '../types';

const INVITE_NEXT =
  'افتح الدعوة علشان تسجّل الدخول أو تعمل حساب. لو ماكنتش مستني الدعوة دي، تجاهل الرسالة.';

export const ar: EmailLocaleTexts = {
  linkHint: 'أو افتح الرابط ده:',
  words: {
    someone: 'أحدهم',
    untitled: 'بلا عنوان',
    owner: 'مالك',
    manager: 'مدير',
    member: 'عضو',
  },
  events: {
    assigned: 'أسنَد {actor} المهمة إليك',
    mentioned: 'أشار إليك {actor}',
    commented: 'علّق {actor}',
    stateChanged: '{actor} غيّر الحالة من {from} لـ {to}',
    stateChangedPlain: 'غيّر {actor} الحالة',
    reacted: 'تفاعل {actor} مع تعليقك بـ {emoji}',
    requestReceived: 'طلب جديد من {actor}',
    requestAssigned: 'أسنَد {actor} الطلب إليك',
    requestDecided: 'اتخذ {actor} قرارًا بشأن الطلب',
  },
  templates: {
    reset: {
      subject: 'إعادة تعيين كلمة المرور',
      body: 'استخدم الرابط اللي تحت علشان تعيّن كلمة مرور جديدة. لو ماطلبتش ده، تجاهل الرسالة.',
      button: 'تعيين كلمة مرور جديدة',
    },
    verify: {
      subject: 'أكّد عنوان بريدك',
      body: 'استخدم الرابط اللي تحت علشان تأكد العنوان ده وتكمّل التسجيل.',
      button: 'تأكيد العنوان',
    },
    magic: {
      subject: 'رابط تسجيل الدخول بتاعك',
      body: 'استخدم الرابط اللي تحت علشان تسجّل الدخول. الرابط بيشتغل مرة واحدة وهينتهي قريب.',
      button: 'تسجيل الدخول',
    },
    inviteProject: {
      subject: 'عندك دعوة لـ {project} على {site_name}',
      body: `{inviter} دعاك تنضم لـ {project} بدور {role}.\n\n${INVITE_NEXT}`,
      button: 'افتح الدعوة',
    },
    inviteTeam: {
      subject: 'عندك دعوة لـ {team} على {site_name}',
      body: `{inviter} دعاك تنضم للفريق {team} بدور {role}.\n\n${INVITE_NEXT}`,
      button: 'افتح الدعوة',
    },
    joinRequested: {
      subject: '{requester} يطلب الانضمام إلى {workspace}',
      body: '{requester} يطلب الانضمام إلى مساحة العمل {workspace} على {site_name}.\n\nأضِف الشخص إلى مشروع أو ارفض الطلب من البريد الوارد.',
      button: 'افتح الطلب',
    },
    joinAccepted: {
      subject: 'تمت إضافتك إلى {workspace}',
      body: '{actor} قبل طلبك للانضمام إلى مساحة العمل {workspace} وأضافك إلى المشروع {project} بدور {role}.',
      button: 'افتح المشروع',
    },
    assigned: {
      subject: '{ref}: اتعيّنت لك',
      body: '{actor} عيّن لك المهمة دي.\n\n{ref}: {title}',
      button: 'افتح المهمة',
    },
    mentioned: {
      subject: '{ref}: حد أشار إليك',
      body: '{actor} أشار إليك في المهمة دي.\n\n{ref}: {title}',
      button: 'افتح المهمة',
    },
    commented: {
      subject: '{ref}: تعليق جديد',
      body: '{actor} علّق على المهمة دي.\n\n{ref}: {title}',
      button: 'افتح التعليق',
    },
    stateChanged: {
      subject: '{ref}: الحالة بقت {to}',
      body: '{actor} غيّر حالة المهمة دي من {from} لـ {to}.\n\n{ref}: {title}',
      button: 'افتح المهمة',
    },
    reacted: {
      subject: '{ref}: {actor} تفاعل مع تعليقك',
      body: '{actor} تفاعل مع تعليقك بـ {emoji}.\n\n{ref}: {title}',
      button: 'افتح التعليق',
    },
    documentMentioned: {
      subject: '{document}: حد أشار إليك',
      body: '{actor} أشار إليك في المستند ده.\n\n{document}',
      button: 'افتح المستند',
    },
    documentCommentMentioned: {
      subject: '{document}: حد أشار إليك',
      body: '{actor} أشار إليك في تعليق على المستند ده.\n\n{document}',
      button: 'افتح المستند',
    },
    memberRequestReceived: {
      subject: 'طلب جديد: {title}',
      body: 'أرسل {actor} طلبًا.\n\n{title}',
      button: 'فتح الطلب',
    },
    memberRequestAssigned: {
      subject: 'أُسند إليك: {title}',
      body: 'أسنَد {actor} هذا الطلب إليك.\n\n{title}',
      button: 'فتح الطلب',
    },
    memberRequestDecided: {
      subject: 'قرار بشأن الطلب: {title}',
      body: 'اتخذ {actor} قرارًا بشأن هذا الطلب.\n\n{title}',
      button: 'فتح الطلب',
    },
    test: {
      subject: 'اختبار بريد {site_name}',
      body: 'لو قريت الرسالة دي، يبقى البريد من {site_name} شغّال.',
      button: '',
    },
  },
};
