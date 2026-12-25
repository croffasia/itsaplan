import type { EmailLocaleTexts } from '../types';

const INVITE_NEXT =
  'دعوت‌نامه را باز کنید تا وارد شوید یا حساب بسازید. اگر انتظار این دعوت را نداشتید، این ایمیل را نادیده بگیرید.';

const DONE = 'دیگر لازم نیست تصمیم بگیرید.';

export const fa: EmailLocaleTexts = {
  linkHint: 'یا این لینک را باز کنید:',
  words: {
    someone: 'یک نفر',
    untitled: 'بدون عنوان',
    owner: 'مالک',
    manager: 'مدیر',
    member: 'عضو',
    due: 'سررسید: {date}',
    more: '{names} و {count} مورد دیگر',
  },
  notices: {
    assigned: {
      head: '{actor} یک تسک را به شما واگذار کرد',
      subject: 'به شما واگذار شد: {ref} {title}',
      button: 'باز کردن تسک',
      detail: '{due}',
    },
    mentioned: {
      head: '{actor} در یک تسک از شما نام برد',
      subject: 'از شما نام برده شد: {ref} {title}',
      button: 'باز کردن تسک',
    },
    commentMentioned: {
      head: '{actor} در یک دیدگاه از شما نام برد',
      subject: 'از شما نام برده شد: {ref} {title}',
      button: 'پاسخ',
    },
    commented: {
      head: '{actor} روی تسکی که دنبال می‌کنید دیدگاه گذاشت',
      subject: 'دیدگاه جدید: {ref} {title}',
      button: 'باز کردن دیدگاه',
    },
    stateChanged: {
      head: '{actor} یک تسک را از {from} به {to} برد',
      subject: 'به {to} رفت: {ref} {title}',
      button: 'باز کردن تسک',
    },
    reacted: {
      head: '{emoji} {actor} به دیدگاه شما واکنش نشان داد',
      subject: 'واکنش به دیدگاه شما: {ref} {title}',
      button: 'باز کردن دیدگاه',
    },
    documentMentioned: {
      head: '{actor} در یک صفحه از شما نام برد',
      subject: 'از شما نام برده شد: {document}',
      button: 'باز کردن صفحه',
    },
    documentCommentMentioned: {
      head: '{actor} در دیدگاه یک صفحه از شما نام برد',
      subject: 'از شما نام برده شد: {document}',
      button: 'پاسخ',
    },
    approvalReceived: {
      head: '{agent} به تأیید شما نیاز دارد',
      subject: 'نیازمند تأیید شما: {title}',
      button: 'تأیید یا رد',
    },
    approvalAssigned: {
      head: '{actor} درخواستی از {agent} را به شما سپرد',
      subject: 'نیازمند تأیید شما: {title}',
      button: 'تأیید یا رد',
    },
    approvalApproved: {
      head: '{actor} درخواستی از {agent} را تأیید کرد',
      subject: 'تأیید شد: {title}',
      button: 'باز کردن درخواست',
      note: DONE,
    },
    approvalRejected: {
      head: '{actor} درخواستی از {agent} را رد کرد',
      subject: 'رد شد: {title}',
      button: 'باز کردن درخواست',
      note: DONE,
    },
    approvalCanceled: {
      head: '{agent} دیگر به تأیید شما نیاز ندارد',
      subject: 'دیگر لازم نیست: {title}',
      button: 'باز کردن درخواست',
    },
    approvalPassedOn: {
      head: 'اکنون {person} دربارهٔ درخواستی از {agent} تصمیم می‌گیرد',
      subject: 'به {person} سپرده شد: {title}',
      button: 'باز کردن درخواست‌ها',
      note: DONE,
    },
  },
  templates: {
    reset: {
      subject: 'بازنشانی گذرواژه',
      body: 'با لینک زیر گذرواژه جدید تنظیم کنید. اگر این درخواست را نداده‌اید، این ایمیل را نادیده بگیرید.',
      button: 'تنظیم گذرواژه جدید',
    },
    verify: {
      subject: 'نشانی ایمیل خود را تأیید کنید',
      body: 'با لینک زیر این نشانی را تأیید کنید و ثبت‌نام را کامل کنید.',
      button: 'تأیید نشانی',
    },
    magic: {
      subject: 'لینک ورود شما',
      body: 'با لینک زیر وارد شوید. این لینک یک بار کار می‌کند و به‌زودی منقضی می‌شود.',
      button: 'ورود',
    },
    inviteProject: {
      subject: 'شما به {project} در {site_name} دعوت شده‌اید',
      body: `{inviter} شما را با نقش {role} به {project} دعوت کرده است.\n\n${INVITE_NEXT}`,
      button: 'باز کردن دعوت‌نامه',
    },
    inviteTeam: {
      subject: 'شما به {team} در {site_name} دعوت شده‌اید',
      body: `{inviter} شما را با نقش {role} به تیم {team} دعوت کرده است.\n\n${INVITE_NEXT}`,
      button: 'باز کردن دعوت‌نامه',
    },
    joinRequested: {
      subject: '{requester} درخواست پیوستن به {workspace} دارد',
      body: '{requester} درخواست پیوستن به فضای کار {workspace} در {site_name} را دارد.\n\nاین فرد را به یک پروژه اضافه کنید یا درخواست را در صندوق ورودی رد کنید.',
      button: 'باز کردن درخواست',
    },
    joinAccepted: {
      subject: 'شما به {workspace} اضافه شدید',
      body: '{actor} درخواست شما برای پیوستن به فضای کار {workspace} را پذیرفت و شما را با نقش {role} به پروژه {project} اضافه کرد.',
      button: 'باز کردن پروژه',
    },
    test: {
      subject: 'آزمایش ایمیل {site_name}',
      body: 'اگر این را می‌خوانید، ایمیل {site_name} کار می‌کند.',
      button: '',
    },
  },
};
