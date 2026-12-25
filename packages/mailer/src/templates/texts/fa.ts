import type { EmailLocaleTexts } from '../types';

const INVITE_NEXT =
  'دعوت‌نامه را باز کنید تا وارد شوید یا حساب بسازید. اگر انتظار این دعوت را نداشتید، این ایمیل را نادیده بگیرید.';

export const fa: EmailLocaleTexts = {
  linkHint: 'یا این لینک را باز کنید:',
  words: {
    someone: 'یک نفر',
    untitled: 'بدون عنوان',
    owner: 'مالک',
    manager: 'مدیر',
    member: 'عضو',
  },
  events: {
    assigned: '{actor} تسک را به شما ارجاع داد',
    mentioned: '{actor} شما را منشن کرد',
    commented: '{actor} دیدگاه داد',
    stateChanged: '{actor} وضعیت را از {from} به {to} تغییر داد',
    stateChangedPlain: '{actor} وضعیت را تغییر داد',
    reacted: '{actor} با {emoji} به دیدگاه شما واکنش نشان داد',
    requestReceived: 'درخواست جدید از {actor}',
    requestAssigned: '{actor} درخواست را به شما ارجاع داد',
    requestDecided: '{actor} دربارهٔ درخواست تصمیم گرفت',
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
    assigned: {
      subject: '{ref}: به شما واگذار شد',
      body: '{actor} این تسک را به شما واگذار کرد.\n\n{ref}: {title}',
      button: 'باز کردن تسک',
    },
    mentioned: {
      subject: '{ref}: از شما نام برده شد',
      body: '{actor} در این تسک از شما نام برد.\n\n{ref}: {title}',
      button: 'باز کردن تسک',
    },
    commented: {
      subject: '{ref}: دیدگاه جدید',
      body: '{actor} روی این تسک دیدگاه گذاشت.\n\n{ref}: {title}',
      button: 'باز کردن دیدگاه',
    },
    stateChanged: {
      subject: '{ref}: وضعیت به {to} تغییر کرد',
      body: '{actor} وضعیت این تسک را از {from} به {to} تغییر داد.\n\n{ref}: {title}',
      button: 'باز کردن تسک',
    },
    reacted: {
      subject: '{ref}: {actor} به دیدگاه شما واکنش نشان داد',
      body: '{actor} با {emoji} به دیدگاه شما واکنش نشان داد.\n\n{ref}: {title}',
      button: 'باز کردن دیدگاه',
    },
    documentMentioned: {
      subject: '{document}: از شما نام برده شد',
      body: '{actor} در این سند از شما نام برد.\n\n{document}',
      button: 'باز کردن سند',
    },
    documentCommentMentioned: {
      subject: '{document}: از شما نام برده شد',
      body: '{actor} در دیدگاهی روی این سند از شما نام برد.\n\n{document}',
      button: 'باز کردن سند',
    },
    memberRequestReceived: {
      subject: 'درخواست جدید: {title}',
      body: '{actor} درخواستی فرستاد.\n\n{title}',
      button: 'باز کردن درخواست',
    },
    memberRequestAssigned: {
      subject: 'به شما واگذار شد: {title}',
      body: '{actor} این درخواست را به شما واگذار کرد.\n\n{title}',
      button: 'باز کردن درخواست',
    },
    memberRequestDecided: {
      subject: 'تصمیم دربارهٔ درخواست: {title}',
      body: '{actor} دربارهٔ این درخواست تصمیم گرفت.\n\n{title}',
      button: 'باز کردن درخواست',
    },
    test: {
      subject: 'آزمایش ایمیل {site_name}',
      body: 'اگر این را می‌خوانید، ایمیل {site_name} کار می‌کند.',
      button: '',
    },
  },
};
