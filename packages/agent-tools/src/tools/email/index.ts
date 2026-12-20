import type { ConfigField, CustomToolEntry, Integration } from '../../types';
import type { MailNames } from './client';
import { listFoldersTool } from './folders';
import { searchTool } from './search';
import { readAttachmentTool, readTool } from './read';
import { markTool, moveTool } from './organize';
import { replyTool, sendTool } from './send';
import { emailIcon, microsoftMailIcon } from './icon';
import { verifyEmail } from './verify';

// Two integrations with the same tools under their own names: Email signs in to any mailbox
// with a password, Microsoft 365 Mail as an app registration a Microsoft 365 mailbox was
// opened to. Each credential form asks only for what its way of signing in needs.

function mailTools(names: MailNames): CustomToolEntry[] {
  return [
    listFoldersTool(names),
    searchTool(names),
    readTool(names),
    readAttachmentTool(names),
    markTool(names),
    moveTool(names),
    sendTool(names),
    replyTool(names),
  ];
}

const ADDRESS: ConfigField = {
  key: 'address',
  label: 'Email address',
  type: 'url',
  required: true,
  placeholder: 'agent@example.com',
};

const SENDING = 'Sending';

export const email: Integration = {
  key: 'email',
  label: 'Email',
  description:
    'Searches, reads and sorts the mail of one mailbox, opens its attachments, and sends and replies from it, over IMAP and SMTP.',
  icon: emailIcon,
  credentialSchema: [
    {
      ...ADDRESS,
      help: 'The mailbox the agent reads and sends from. It is also the sign-in name.',
    },
    {
      key: 'password',
      label: 'Password',
      type: 'secret',
      required: true,
      help: 'An app password for this mailbox. In Gmail, turn on 2-Step Verification, then create one under [App passwords](https://myaccount.google.com/apppasswords).',
    },
    {
      key: 'imapHost',
      label: 'IMAP server',
      type: 'url',
      required: true,
      placeholder: 'imap.gmail.com',
      help: 'The server the agent reads mail from.',
    },
    {
      key: 'imapPort',
      label: 'IMAP port',
      type: 'number',
      required: false,
      placeholder: '993',
      help: '993 by default. Another port must offer STARTTLS.',
    },
    {
      key: 'smtpHost',
      label: 'SMTP server',
      type: 'url',
      required: false,
      group: SENDING,
      placeholder: 'smtp.gmail.com',
      help: 'The server the agent sends mail through. Without it, the agent only reads.',
    },
    {
      key: 'smtpPort',
      label: 'SMTP port',
      type: 'number',
      required: false,
      group: SENDING,
      placeholder: '465',
      help: '465 by default. Another port, such as 587, must offer STARTTLS.',
    },
  ],
  verify: verifyEmail,
  tools: mailTools({ prefix: 'email', label: 'Email' }),
};

export const microsoftMail: Integration = {
  key: 'outlook',
  label: 'Microsoft 365 Mail',
  description:
    'Searches, reads and sorts the mail of one Microsoft 365 mailbox, opens its attachments, and sends and replies from it.',
  icon: microsoftMailIcon,
  credentialSchema: [
    {
      ...ADDRESS,
      help: 'The mailbox the agent reads and sends from. The app registration has to be opened to it.',
    },
    {
      key: 'tenantId',
      label: 'Tenant ID',
      type: 'url',
      required: true,
      help:
        'The directory (tenant) ID of the app registration the mailbox signs in as:\n\n' +
        '1. In Entra ID, register an app and add a client secret, or take the app the instance already sends its mail through. Grant it the Office 365 Exchange Online application permissions `IMAP.AccessAsApp` and `SMTP.SendAsApp`, with admin consent.\n' +
        '2. In Exchange Online PowerShell, register its service principal and open this mailbox to it: `New-ServicePrincipal -AppId <client id> -ObjectId <enterprise app object id>`, then `Add-MailboxPermission -Identity <mailbox> -User <service principal id> -AccessRights FullAccess`.\n' +
        '3. Turn on SMTP AUTH for the mailbox: `Set-CASMailbox <mailbox> -SmtpClientAuthenticationDisabled $false`.\n\n' +
        "The app reaches only the mailboxes opened to it. See [Microsoft's guide](https://learn.microsoft.com/exchange/client-developer/legacy-protocols/how-to-authenticate-an-imap-pop-smtp-application-by-using-oauth).",
    },
    {
      key: 'clientId',
      label: 'Client ID',
      type: 'string',
      required: true,
      help: 'The application (client) ID of the app registration.',
    },
    {
      key: 'clientSecret',
      label: 'Client secret',
      type: 'secret',
      required: true,
      help: "The value of the app registration's client secret.",
    },
  ],
  verify: verifyEmail,
  tools: mailTools({ prefix: 'outlook', label: 'Outlook' }),
};
