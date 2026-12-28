export interface EmailText {
  subject: string;
  body: string;
  button: string;
}

// What a notification says, in the variables of its email.
export interface NoticeText {
  // What happened. The first line of a message in Telegram, Slack and Discord, the title of a
  // push notification, and the heading of the email.
  head: string;
  subject: string;
  // The button of the email. The messengers show it as a button or as a link.
  button: string;
  // A fact beside the project, such as the due date.
  detail?: string;
  // What is left to do, in words.
  note?: string;
}

export type CoreNoticeKey =
  | 'assigned'
  | 'mentioned'
  | 'commentMentioned'
  | 'commented'
  | 'stateChanged'
  | 'reacted'
  | 'documentMentioned'
  | 'documentCommentMentioned'
  | 'approvalReceived'
  | 'approvalAssigned'
  | 'approvalApproved'
  | 'approvalRejected'
  | 'approvalCanceled'
  | 'approvalPassedOn';

export type CoreTextKey =
  | 'reset'
  | 'verify'
  | 'magic'
  | 'inviteProject'
  | 'inviteTeam'
  | 'joinRequested'
  | 'joinAccepted'
  | 'test';

export type CoreEmailKey = CoreTextKey | CoreNoticeKey;

// Words a message fills in by itself: a role name, a value that has no name of its own, or what
// stands around a value.
export interface EmailWords {
  someone: string;
  untitled: string;
  owner: string;
  manager: string;
  member: string;
  due: string;
  more: string;
}

export interface EmailLocaleTexts {
  // Stands before the address under the button.
  linkHint: string;
  words: EmailWords;
  notices: Record<CoreNoticeKey, NoticeText>;
  templates: Record<CoreTextKey, EmailText>;
}
