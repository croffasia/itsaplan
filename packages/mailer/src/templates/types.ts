export interface EmailText {
  subject: string;
  body: string;
  button: string;
}

export type CoreEmailKey =
  | 'reset'
  | 'verify'
  | 'magic'
  | 'inviteProject'
  | 'inviteTeam'
  | 'joinRequested'
  | 'joinAccepted'
  | 'assigned'
  | 'mentioned'
  | 'commented'
  | 'stateChanged'
  | 'reacted'
  | 'documentMentioned'
  | 'documentCommentMentioned'
  | 'memberRequestReceived'
  | 'memberRequestAssigned'
  | 'memberRequestDecided'
  | 'test';

// Words a message fills in by itself: a role name, or a value that has no name of its own.
export interface EmailWords {
  someone: string;
  untitled: string;
  owner: string;
  manager: string;
  member: string;
}

// What happened, in one line: the Telegram, Slack and Discord messages and the push
// notification say it under the issue, the document or the request.
export type EventPhrase =
  | 'assigned'
  | 'mentioned'
  | 'commented'
  | 'stateChanged'
  | 'stateChangedPlain'
  | 'reacted'
  | 'requestReceived'
  | 'requestAssigned'
  | 'requestDecided';

export interface EmailLocaleTexts {
  // Stands before the address under the button.
  linkHint: string;
  words: EmailWords;
  events: Record<EventPhrase, string>;
  templates: Record<CoreEmailKey, EmailText>;
}
