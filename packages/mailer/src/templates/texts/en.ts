import type { EmailLocaleTexts } from '../types';

const INVITE_NEXT =
  'Open the invitation to sign in or create an account. If you did not expect this invitation, you can ignore this email.';

const DONE = 'You no longer need to decide.';

export const en: EmailLocaleTexts = {
  linkHint: 'Or open this link:',
  words: {
    someone: 'Someone',
    untitled: 'Untitled',
    owner: 'owner',
    manager: 'manager',
    member: 'member',
    due: 'Due {date}',
    more: '{names} and {count} more',
  },
  notices: {
    assigned: {
      head: '{actor} assigned an issue to you',
      subject: 'Assigned to you: {ref} {title}',
      button: 'Open the issue',
      detail: '{due}',
    },
    mentioned: {
      head: '{actor} mentioned you in an issue',
      subject: 'You were mentioned: {ref} {title}',
      button: 'Open the issue',
    },
    commentMentioned: {
      head: '{actor} mentioned you in a comment',
      subject: 'You were mentioned: {ref} {title}',
      button: 'Reply',
    },
    commented: {
      head: '{actor} commented on an issue you watch',
      subject: 'New comment: {ref} {title}',
      button: 'Open the comment',
    },
    stateChanged: {
      head: '{actor} moved an issue from {from} to {to}',
      subject: 'Moved to {to}: {ref} {title}',
      button: 'Open the issue',
    },
    reacted: {
      head: '{emoji} {actor} reacted to your comment',
      subject: 'Reaction to your comment: {ref} {title}',
      button: 'Open the comment',
    },
    documentMentioned: {
      head: '{actor} mentioned you on a page',
      subject: 'You were mentioned: {document}',
      button: 'Open the page',
    },
    documentCommentMentioned: {
      head: '{actor} mentioned you in a comment on a page',
      subject: 'You were mentioned: {document}',
      button: 'Reply',
    },
    approvalReceived: {
      head: '{agent} needs your approval',
      subject: 'Needs your approval: {title}',
      button: 'Approve or reject',
    },
    approvalAssigned: {
      head: '{actor} passed you a request from {agent}',
      subject: 'Needs your approval: {title}',
      button: 'Approve or reject',
    },
    approvalApproved: {
      head: '{actor} approved a request from {agent}',
      subject: 'Approved: {title}',
      button: 'Open the request',
      note: DONE,
    },
    approvalRejected: {
      head: '{actor} rejected a request from {agent}',
      subject: 'Rejected: {title}',
      button: 'Open the request',
      note: DONE,
    },
    approvalCanceled: {
      head: '{agent} no longer needs your approval',
      subject: 'No longer needed: {title}',
      button: 'Open the request',
    },
    approvalPassedOn: {
      head: '{person} now decides on a request from {agent}',
      subject: 'Passed to {person}: {title}',
      button: 'Open requests',
      note: DONE,
    },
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
    test: {
      subject: '{site_name} email test',
      body: 'If you can read this, email from {site_name} works.',
      button: '',
    },
  },
};
