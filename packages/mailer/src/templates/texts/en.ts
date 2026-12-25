import type { EmailLocaleTexts } from '../types';

const INVITE_NEXT =
  'Open the invitation to sign in or create an account. If you did not expect this invitation, you can ignore this email.';

export const en: EmailLocaleTexts = {
  linkHint: 'Or open this link:',
  words: {
    someone: 'Someone',
    untitled: 'Untitled',
    owner: 'owner',
    manager: 'manager',
    member: 'member',
  },
  events: {
    assigned: 'Assigned by {actor}',
    mentioned: 'Mentioned by {actor}',
    commented: 'New comment by {actor}',
    stateChanged: 'Status changed from {from} to {to} by {actor}',
    stateChangedPlain: 'Status changed by {actor}',
    reacted: '{actor} reacted to your comment with {emoji}',
    requestReceived: 'New request from {actor}',
    requestAssigned: 'Request assigned to you by {actor}',
    requestDecided: '{actor} decided on the request',
  },
  templates: {
    reset: {
      subject: 'Reset your password',
      body: 'Use the link below to set a new password. Ignore this email if you did not ask for it.',
      button: 'Set a new password',
    },
    verify: {
      subject: 'Confirm your email address',
      body: 'Use the link below to confirm this address and finish signing up.',
      button: 'Confirm the address',
    },
    magic: {
      subject: 'Your sign-in link',
      body: 'Use the link below to sign in. It works once and expires shortly.',
      button: 'Sign in',
    },
    inviteProject: {
      subject: 'You were invited to {project} on {site_name}',
      body: `{inviter} invited you to join {project} as {role}.\n\n${INVITE_NEXT}`,
      button: 'Open the invitation',
    },
    inviteTeam: {
      subject: 'You were invited to {team} on {site_name}',
      body: `{inviter} invited you to join the team {team} as {role}.\n\n${INVITE_NEXT}`,
      button: 'Open the invitation',
    },
    joinRequested: {
      subject: '{requester} asks to join {workspace}',
      body: '{requester} asks to join the workspace {workspace} on {site_name}.\n\nAdd them to a project or decline the request in your inbox.',
      button: 'Open the request',
    },
    joinAccepted: {
      subject: 'You were added to {workspace}',
      body: '{actor} accepted your request to join the workspace {workspace} and added you to the project {project} as {role}.',
      button: 'Open the project',
    },
    assigned: {
      subject: '{ref}: assigned to you',
      body: '{actor} assigned this issue to you.\n\n{ref}: {title}',
      button: 'Open the issue',
    },
    mentioned: {
      subject: '{ref}: you were mentioned',
      body: '{actor} mentioned you on this issue.\n\n{ref}: {title}',
      button: 'Open the issue',
    },
    commented: {
      subject: '{ref}: new comment',
      body: '{actor} commented on this issue.\n\n{ref}: {title}',
      button: 'Open the comment',
    },
    stateChanged: {
      subject: '{ref}: status changed to {to}',
      body: '{actor} changed the status of this issue from {from} to {to}.\n\n{ref}: {title}',
      button: 'Open the issue',
    },
    reacted: {
      subject: '{ref}: {actor} reacted to your comment',
      body: '{actor} reacted to your comment with {emoji}.\n\n{ref}: {title}',
      button: 'Open the comment',
    },
    documentMentioned: {
      subject: '{document}: you were mentioned',
      body: '{actor} mentioned you in this document.\n\n{document}',
      button: 'Open the document',
    },
    documentCommentMentioned: {
      subject: '{document}: you were mentioned',
      body: '{actor} mentioned you in a comment on this document.\n\n{document}',
      button: 'Open the document',
    },
    memberRequestReceived: {
      subject: 'New request: {title}',
      body: '{actor} sent a request.\n\n{title}',
      button: 'Open the request',
    },
    memberRequestAssigned: {
      subject: 'Assigned to you: {title}',
      body: '{actor} made you responsible for this request.\n\n{title}',
      button: 'Open the request',
    },
    memberRequestDecided: {
      subject: 'Decided: {title}',
      body: '{actor} decided on this request.\n\n{title}',
      button: 'Open the request',
    },
    test: {
      subject: '{site_name} email test',
      body: 'If you can read this, email from {site_name} works.',
      button: '',
    },
  },
};
