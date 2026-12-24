import type { useTranslations } from 'next-intl';
import type { Notification } from '@/lib/api/endpoints/notifications';
import {
  teamSpaceKey,
  workspaceSpaceKey,
  type DocumentSpaceKey,
} from '@/lib/api/endpoints/documents';
import {
  commentPath,
  documentPath,
  homeTeamDocumentPath,
  homeInitiativePath,
  homeWorkspaceDocumentPath,
  issuePath,
} from '@/utils/paths';
import { notificationKindOf, type NotificationKind } from '@/utils/notificationKinds';

type EventMessages = ReturnType<typeof useTranslations<'inbox.event'>>;

// What a notification is about: the person asking to join, the initiative, the document, an
// extension's object, or the issue by its identifier and title.
export function notificationSubject(n: Notification, untitled: string): string {
  if (n.joinRequestId != null) return n.actorName ?? '';
  if (n.initiativeId != null) return n.initiativeTitle ?? '';
  if (n.extensionId != null) return n.extensionTitle ?? '';
  return n.documentId != null
    ? [n.documentIcon, n.documentTitle?.trim() || untitled].filter(Boolean).join(' ')
    : `${n.projectKey}-${n.issueSeq} ${n.issueTitle}`;
}

// Where a notification is, to show beside it: its project's path out of `paths`, or the team of
// a page of a team's own Docs. A page of the workspace's has none.
export function notificationPlace(n: Notification, paths: Map<number, string[]>): string[] {
  if (n.projectId !== null) return paths.get(n.projectId) ?? (n.projectName ? [n.projectName] : []);
  return n.documentTeamName ? [n.documentTeamName] : [];
}

// The verb phrase for a notification, addressed to the reader ("you").
export function notificationEventText(n: Notification, te: EventMessages): string {
  const who = n.actorName ?? te('someone');
  if (n.type === 'reacted') return te('reacted', { who, emoji: n.reactionEmoji ?? '' });
  if (n.type !== 'state_changed') return te(n.type as 'assigned', { who });
  return n.fromState && n.toState
    ? te('stateChanged', { who, from: n.fromState, to: n.toState })
    : te('stateChangedPlain', { who });
}

// The refs of a notification's project and of the team of its page, which the notification row
// does not carry.
export interface NotificationRefs {
  project?: string;
  team?: string;
}

type NotificationTarget = Pick<
  Notification,
  | 'type'
  | 'projectId'
  | 'documentTeamId'
  | 'documentId'
  | 'issueSeq'
  | 'issueCommentId'
  | 'initiativeId'
  | 'extensionId'
>;

// Where a notification leads in workspace `ws`: its initiative, its page, its comment, its
// issue, or the extension's object. Null while a ref it needs is not known.
export function notificationPath(
  n: NotificationTarget,
  ws: string,
  refs: NotificationRefs,
  kinds: NotificationKind[],
): string | null {
  if (n.initiativeId != null) return homeInitiativePath(ws, n.initiativeId);
  if (n.projectId === null) {
    if (n.documentId == null) return null;
    if (n.documentTeamId === null) return homeWorkspaceDocumentPath(ws, n.documentId);
    return refs.team ? homeTeamDocumentPath(ws, refs.team, n.documentId) : null;
  }
  if (!refs.project) return null;
  if (n.extensionId != null)
    return notificationKindOf(kinds, n)?.path(ws, refs.project, n.extensionId) ?? null;
  if (n.documentId != null) return documentPath(ws, refs.project, n.documentId);
  if (n.issueSeq == null) return null;
  return n.issueCommentId != null
    ? commentPath(ws, refs.project, n.issueSeq, n.issueCommentId)
    : issuePath(ws, refs.project, n.issueSeq);
}

// The Docs of a page's notification: its project's, by `projectRef`, its team's own or the
// workspace's.
export function notificationSpaceKey(
  n: Pick<Notification, 'projectId' | 'documentTeamId' | 'workspaceId'>,
  projectRef: string,
): DocumentSpaceKey {
  if (n.projectId !== null) return projectRef;
  return n.documentTeamId !== null
    ? teamSpaceKey(n.documentTeamId)
    : workspaceSpaceKey(n.workspaceId);
}
