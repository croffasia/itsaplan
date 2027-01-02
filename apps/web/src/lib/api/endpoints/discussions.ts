import { request } from '@/lib/api/core/client';
import type { ActivityPayload, CommentReaction } from '@/lib/api/endpoints/activity';
import type { StateType } from '@/lib/api/endpoints/columns';

// Discussions: the comments of the issues, Docs pages and initiatives a person follows, read
// as chats. A message is written through the comment routes of its object.
export type DiscussionKind = 'issue' | 'document' | 'initiative';

export interface DiscussionRef {
  kind: DiscussionKind;
  id: number;
}

interface DiscussionPlace {
  // The project an issue or a project's page opens in, as "<teamRef>.<key>".
  projectRef: string | null;
  // The team of a page of a team's own Docs.
  teamRef: string | null;
  sequenceNumber: number | null;
}

export interface DiscussionListItem extends DiscussionRef, DiscussionPlace {
  title: string;
  // The issue's key ("MKT-42").
  key: string | null;
  // The page's emoji.
  icon: string | null;
  stateType: StateType | null;
  stateColor: string | null;
  // The initiative's status.
  status: string | null;
  lastMessage: {
    authorName: string | null;
    authorImage: string | null;
    agent: boolean;
    body: string;
    createdAt: string;
  };
  unread: number;
}

export interface DiscussionPage {
  items: DiscussionListItem[];
  nextCursor: string | null;
}

export interface DiscussionPerson {
  id: string;
  name: string;
  image: string | null;
}

export interface Discussion extends DiscussionRef, DiscussionPlace {
  title: string;
  key: string | null;
  icon: string | null;
  state: { name: string; color: string; stateType: StateType } | null;
  status: string | null;
  priority: string | null;
  // The issue's assignee, the initiative's owner, the page's owner or author.
  person: DiscussionPerson | null;
  // The issue's due date, the initiative's target date, when the page was last edited.
  date: string | null;
  text: string;
  archived: boolean;
  // The Docs a page is in: its project's, its team's own, or the workspace's when both are null.
  projectId: number | null;
  teamId: number | null;
  participants: DiscussionPerson[];
  // The comments the viewer can read in it, those of an initiative's issues included.
  comments: number;
  // The page's threads on selected text not resolved yet; 0 for an issue or an initiative.
  openThreads: number;
  following: boolean;
  canComment: boolean;
  // Whether the viewer may write internal comments, which only an issue has.
  canCommentInternally: boolean;
  // Whether the viewer may add files to the object, where a message's files go.
  canAttach: boolean;
}

export interface DiscussionMessage {
  // "a<id>" for an issue's or an initiative's entry, "c<id>" for a page's comment, "r…" for an
  // event read from a page's versions.
  id: string;
  type: 'comment' | 'event';
  commentId: number | null;
  documentCommentId: string | null;
  createdAt: string;
  editedAt: string | null;
  author: { id: string | null; name: string | null; image: string | null; agent: boolean };
  body: string | null;
  // An internal comment on an issue.
  internal: boolean;
  replyTo: { id: string; authorName: string | null; body: string } | null;
  quote: string | null;
  // When the page's thread on `quote` was resolved, and by whom.
  resolved: { at: string; byName: string | null } | null;
  reactions: CommentReaction[];
  // In an initiative's discussion, the issue a message comes from, with the viewer's rights on it.
  issue: {
    id: number;
    identifier: string;
    projectRef: string;
    canComment: boolean;
    canAttach: boolean;
  } | null;
  action: string | null;
  payload: ActivityPayload | null;
  // On a page edit: the version before it, its last version and how many blocks it changed.
  edit: { from: number; to: number; blocks: number } | null;
}

export interface DiscussionMessagePage {
  items: DiscussionMessage[];
  readThrough: number | null;
  nextCursor: string | null;
}

const path = (ref: DiscussionRef) => `/discussions/${ref.kind}/${ref.id}`;

export function listDiscussions(
  workspaceId: number,
  params: { cursor?: string | null; search?: string },
): Promise<DiscussionPage> {
  const q = new URLSearchParams();
  if (params.cursor) q.set('cursor', params.cursor);
  if (params.search) q.set('search', params.search);
  const qs = q.toString();
  return request<DiscussionPage>(`/workspaces/${workspaceId}/discussions${qs ? `?${qs}` : ''}`);
}

export const getUnreadDiscussions = (workspaceId: number) =>
  request<{ unread: number }>(`/workspaces/${workspaceId}/discussions/unread`);

export const getDiscussion = (ref: DiscussionRef) => request<Discussion>(path(ref));

export const listDiscussionMessages = (ref: DiscussionRef, cursor: string | null) =>
  request<DiscussionMessagePage>(
    `${path(ref)}/messages${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`,
  );

export const markDiscussionRead = (ref: DiscussionRef, through: number) =>
  request<void>(`${path(ref)}/read`, { method: 'POST', body: JSON.stringify({ through }) });

export const setDiscussionFollowing = (ref: DiscussionRef, following: boolean) =>
  request<void>(`${path(ref)}/following`, {
    method: 'PUT',
    body: JSON.stringify({ following }),
  });
