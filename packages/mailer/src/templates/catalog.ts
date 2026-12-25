import { LOCALES, type Locale } from '../locale';
import type {
  CoreNoticeKey,
  CoreTextKey,
  EmailLocaleTexts,
  EmailText,
  EmailWords,
  NoticeText,
} from './types';
import { ar } from './texts/ar';
import { de } from './texts/de';
import { en } from './texts/en';
import { esES } from './texts/es-ES';
import { fa } from './texts/fa';
import { fr } from './texts/fr';
import { id } from './texts/id';
import { it } from './texts/it';
import { ko } from './texts/ko';
import { ptBR } from './texts/pt-BR';
import { ru } from './texts/ru';
import { tr } from './texts/tr';
import { uk } from './texts/uk';
import { zhCN } from './texts/zh-CN';
import { zhTW } from './texts/zh-TW';

const LOCALE_TEXTS: Record<Locale, EmailLocaleTexts> = {
  en,
  uk,
  ru,
  'zh-CN': zhCN,
  'zh-TW': zhTW,
  ar,
  fa,
  fr,
  'pt-BR': ptBR,
  id,
  it,
  'es-ES': esES,
  ko,
  de,
  tr,
};

type ByLocale<Text> = { en: Text } & Partial<Record<Locale, Text>>;

// What makes an email editable in god mode. The god mode page reads its name and its group's
// from the messages `god.emailTemplates.templates.<key>` and `.groups.<group>`.
export interface EmailTemplate {
  key: string;
  group: string;
  // The {names} its text may use, with the value each one has in the preview.
  samples: Record<string, string>;
  // Where its link goes in the preview. Null for an email with no link and no button.
  samplePath: string | null;
  // English is required. A language with no text of its own sends the English one.
  texts: ByLocale<EmailText>;
  // For the email of a notification: what the messengers and the push notification say.
  notice?: Notice;
}

export interface Notice {
  // The emoji a message in the messengers begins with. Absent when the head brings its own.
  emoji?: string;
  // What it is about, in the variables of the email.
  object: string;
  // The variable that holds what a person wrote.
  quote?: string;
  texts: ByLocale<NoticeText>;
}

// The email of a notification, written from what the notification says.
export function noticeTemplate({
  notice,
  ...template
}: Omit<EmailTemplate, 'texts'> & { notice: Notice }): EmailTemplate {
  const { object, quote, texts } = notice;
  const emailText = ({ head, subject, button, detail, note }: NoticeText): EmailText => ({
    subject,
    body: [
      `## ${head}`,
      [`**${object}**`, '{project}', detail].filter(Boolean).join('\n'),
      quote && `> {${quote}}`,
      note,
    ]
      .filter(Boolean)
      .join('\n\n'),
    button,
  });
  const byLocale = Object.entries(texts).map(([locale, text]) => [locale, emailText(text)]);
  return { ...template, notice, texts: Object.fromEntries(byLocale) as EmailTemplate['texts'] };
}

function core(
  key: CoreTextKey,
  group: string,
  samples: Record<string, string>,
  samplePath: string | null,
): EmailTemplate {
  const texts = Object.fromEntries(LOCALES.map((l) => [l, LOCALE_TEXTS[l].templates[key]]));
  return { key, group, samples, samplePath, texts: texts as EmailTemplate['texts'] };
}

function coreNotice(
  key: CoreNoticeKey,
  samples: Record<string, string>,
  samplePath: string,
  notice: Omit<Notice, 'texts'>,
): EmailTemplate {
  const texts = Object.fromEntries(LOCALES.map((l) => [l, LOCALE_TEXTS[l].notices[key]]));
  return noticeTemplate({
    key,
    group: 'notifications',
    samples: { ...samples, project: 'Website redesign' },
    samplePath,
    notice: { ...notice, texts: texts as Notice['texts'] },
  });
}

const ACTOR = { actor: 'Maria Lopez' };
const ISSUE = { ...ACTOR, ref: 'WEB-42', title: 'Fix the login redirect' };
const DOCUMENT = { ...ACTOR, document: 'Q3 launch plan' };
const APPROVAL = { agent: 'Triage agent', title: 'Delete an issue - WEB-17 Old banner' };

const ISSUE_PATH = '/acme/WEB/issue/42';
const COMMENT_PATH = `${ISSUE_PATH}#comment-7`;
const DOCUMENT_PATH = '/acme/WEB/docs/7';
const REQUESTS_PATH = '/acme/-/requests';
const APPROVAL_PATH = `${REQUESTS_PATH}?approval=41`;

const CORE_TEMPLATES: EmailTemplate[] = [
  core('reset', 'signIn', {}, '/reset-password?token=example'),
  core('verify', 'signIn', {}, '/verify-email?token=example'),
  core('magic', 'signIn', {}, '/magic-link?token=example'),
  core(
    'inviteProject',
    'invitations',
    { inviter: 'Maria Lopez', project: 'Website redesign', role: 'member' },
    '/invite/example',
  ),
  core(
    'inviteTeam',
    'invitations',
    { inviter: 'Maria Lopez', team: 'Acme', role: 'member' },
    '/invite/example',
  ),
  core(
    'joinRequested',
    'invitations',
    { requester: 'maria@example.com', workspace: 'Acme' },
    '/acme/-/inbox',
  ),
  core(
    'joinAccepted',
    'invitations',
    { actor: 'Maria Lopez', workspace: 'Acme', project: 'Website redesign', role: 'member' },
    '/acme/ops/WEB',
  ),
  coreNotice('assigned', { ...ISSUE, due: 'Due Dec 30' }, ISSUE_PATH, {
    object: '{ref} {title}',
    emoji: '📌',
  }),
  coreNotice('mentioned', ISSUE, ISSUE_PATH, { object: '{ref} {title}', emoji: '💬' }),
  coreNotice(
    'commentMentioned',
    { ...ISSUE, comment: '@andrew can you check this on Safari before we ship?' },
    COMMENT_PATH,
    { object: '{ref} {title}', emoji: '💬', quote: 'comment' },
  ),
  coreNotice(
    'commented',
    { ...ISSUE, comment: 'The redirect works now, only the mobile menu is left.' },
    COMMENT_PATH,
    { object: '{ref} {title}', emoji: '💬', quote: 'comment' },
  ),
  coreNotice('stateChanged', { ...ISSUE, from: 'In progress', to: 'Done' }, ISSUE_PATH, {
    object: '{ref} {title}',
    emoji: '🔄',
  }),
  coreNotice(
    'reacted',
    { ...ISSUE, emoji: '👍', comment: 'I will test it on Safari today.' },
    COMMENT_PATH,
    { object: '{ref} {title}', quote: 'comment' },
  ),
  coreNotice('documentMentioned', DOCUMENT, DOCUMENT_PATH, { object: '{document}', emoji: '💬' }),
  coreNotice(
    'documentCommentMentioned',
    { ...DOCUMENT, comment: '@andrew is the date in the second section final?' },
    DOCUMENT_PATH,
    { object: '{document}', emoji: '💬', quote: 'comment' },
  ),
  coreNotice('approvalReceived', APPROVAL, APPROVAL_PATH, {
    object: '{title}',
    emoji: '📥',
  }),
  coreNotice('approvalAssigned', { ...ACTOR, ...APPROVAL }, APPROVAL_PATH, {
    object: '{title}',
    emoji: '📌',
  }),
  coreNotice(
    'approvalApproved',
    { ...ACTOR, ...APPROVAL, comment: 'The new banner is live.' },
    APPROVAL_PATH,
    { object: '{title}', emoji: '✅', quote: 'comment' },
  ),
  coreNotice(
    'approvalRejected',
    { ...ACTOR, ...APPROVAL, comment: 'Keep it until the new banner is live.' },
    APPROVAL_PATH,
    { object: '{title}', emoji: '❌', quote: 'comment' },
  ),
  coreNotice('approvalCanceled', APPROVAL, APPROVAL_PATH, { object: '{title}', emoji: '🚫' }),
  coreNotice('approvalPassedOn', { person: 'Maria Lopez', ...APPROVAL }, REQUESTS_PATH, {
    object: '{title}',
    emoji: '↪️',
  }),
  core('test', 'service', {}, null),
];

let templates = CORE_TEMPLATES;

// The templates of an edition's own emails, beside the core's: they get the god mode editor,
// the layout and the languages as they are, and go out through composeEmail in @repo/auth.
// Each call replaces the previous ones; a key already taken throws and the previous set
// stays. What god saved for a template that goes away stays stored.
export function setExtraEmailTemplates(extra: EmailTemplate[]): void {
  const next = [...CORE_TEMPLATES, ...extra];
  const keys = new Set<string>();
  for (const { key } of next) {
    if (keys.has(key)) throw new Error(`Duplicate email template key "${key}".`);
    keys.add(key);
  }
  templates = next;
}

export function emailTemplates(): EmailTemplate[] {
  return templates;
}

export function emailTemplate(key: string): EmailTemplate | undefined {
  return templates.find((template) => template.key === key);
}

export function defaultEmailText(template: EmailTemplate, locale: Locale): EmailText {
  return template.texts[locale] ?? template.texts.en;
}

export function emailLinkHint(locale: Locale): string {
  return LOCALE_TEXTS[locale].linkHint;
}

export function emailWords(locale: Locale): EmailWords {
  return LOCALE_TEXTS[locale].words;
}
