import type { EmailLocaleTexts } from '../types';

const INVITE_NEXT =
  'افتح الدعوة لتسجيل الدخول أو إنشاء حساب. إذا لم تكن تتوقع هذه الدعوة فتجاهل الرسالة.';

const DONE = 'لم يعد عليك اتخاذ قرار.';

export const ar: EmailLocaleTexts = {
  linkHint: 'أو افتح هذا الرابط:',
  words: {
    someone: 'أحدهم',
    untitled: 'بلا عنوان',
    owner: 'مالك',
    manager: 'مدير',
    member: 'عضو',
    due: 'تاريخ الاستحقاق: {date}',
    more: '{names} و{count} غيرها',
  },
  notices: {
    assigned: {
      head: 'أسنَد {actor} مهمة إليك',
      subject: 'أُسندت إليك: {ref} {title}',
      button: 'افتح المهمة',
      detail: '{due}',
    },
    mentioned: {
      head: 'أشار إليك {actor} في مهمة',
      subject: 'تمت الإشارة إليك: {ref} {title}',
      button: 'افتح المهمة',
    },
    commentMentioned: {
      head: 'أشار إليك {actor} في تعليق',
      subject: 'تمت الإشارة إليك: {ref} {title}',
      button: 'رد',
    },
    commented: {
      head: 'علّق {actor} على مهمة تتابعها',
      subject: 'تعليق جديد: {ref} {title}',
      button: 'افتح التعليق',
    },
    stateChanged: {
      head: 'نقل {actor} مهمة من {from} إلى {to}',
      subject: 'نُقلت إلى {to}: {ref} {title}',
      button: 'افتح المهمة',
    },
    reacted: {
      head: '{emoji} تفاعل {actor} مع تعليقك',
      subject: 'تفاعل مع تعليقك: {ref} {title}',
      button: 'افتح التعليق',
    },
    documentMentioned: {
      head: 'أشار إليك {actor} في صفحة',
      subject: 'تمت الإشارة إليك: {document}',
      button: 'افتح الصفحة',
    },
    documentCommentMentioned: {
      head: 'أشار إليك {actor} في تعليق على صفحة',
      subject: 'تمت الإشارة إليك: {document}',
      button: 'رد',
    },
    approvalReceived: {
      head: 'يحتاج {agent} إلى موافقتك',
      subject: 'مطلوب موافقتك: {title}',
      button: 'موافقة أو رفض',
    },
    approvalAssigned: {
      head: 'حوّل {actor} إليك طلبًا من {agent}',
      subject: 'مطلوب موافقتك: {title}',
      button: 'موافقة أو رفض',
    },
    approvalApproved: {
      head: 'وافق {actor} على طلب من {agent}',
      subject: 'تمت الموافقة: {title}',
      button: 'افتح الطلب',
      note: DONE,
    },
    approvalRejected: {
      head: 'رفض {actor} طلبًا من {agent}',
      subject: 'تم الرفض: {title}',
      button: 'افتح الطلب',
      note: DONE,
    },
    approvalCanceled: {
      head: 'لم يعد {agent} بحاجة إلى موافقتك',
      subject: 'لم تعد الموافقة مطلوبة: {title}',
      button: 'افتح الطلب',
    },
    approvalPassedOn: {
      head: 'القرار بشأن طلب من {agent} أصبح لدى {person}',
      subject: 'حُوّل إلى {person}: {title}',
      button: 'افتح الطلبات',
      note: DONE,
    },
  },
  templates: {
    reset: {
      subject: 'إعادة تعيين كلمة المرور',
      body: 'استخدم الرابط أدناه لتعيين كلمة مرور جديدة. إذا لم تطلب ذلك فتجاهل الرسالة.',
      button: 'تعيين كلمة مرور جديدة',
    },
    verify: {
      subject: 'أكّد عنوان بريدك',
      body: 'استخدم الرابط أدناه لتأكيد هذا العنوان وإكمال التسجيل.',
      button: 'تأكيد العنوان',
    },
    magic: {
      subject: 'رابط تسجيل دخولك',
      body: 'استخدم الرابط أدناه لتسجيل الدخول. يعمل الرابط مرة واحدة وتنتهي صلاحيته قريبًا.',
      button: 'تسجيل الدخول',
    },
    inviteProject: {
      subject: 'دعوة إلى {project} على {site_name}',
      body: `دعاك {inviter} إلى الانضمام إلى {project} بدور {role}.\n\n${INVITE_NEXT}`,
      button: 'افتح الدعوة',
    },
    inviteTeam: {
      subject: 'دعوة إلى {team} على {site_name}',
      body: `دعاك {inviter} إلى الانضمام إلى فريق {team} بدور {role}.\n\n${INVITE_NEXT}`,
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
    test: {
      subject: 'اختبار بريد {site_name}',
      body: 'إذا وصلتك هذه الرسالة فالبريد من {site_name} يعمل.',
      button: '',
    },
  },
};
