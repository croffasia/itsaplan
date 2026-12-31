import { request } from '@/lib/api/core/client';

// Who can be mentioned: a project member or an agent, addressed by their handle.
export interface MentionCandidate {
  userId: string;
  name: string;
  username: string;
  image: string | null;
  kind: 'member' | 'agent';
}

export type MentionPlace = 'comment' | 'text';

// Where a mention is written, which decides whom it reaches. A page's `spaceKey` names its Docs
// (DocumentSpaceKey), so its candidates sit under the page in the cache.
export type MentionSource =
  | { projectKey: string; on: 'issue'; place: MentionPlace; internal?: boolean }
  | { spaceKey: string; on: 'document'; documentId: number; place: MentionPlace }
  | { on: 'initiative'; initiativeId: number };

export function listMentionCandidates(source: MentionSource): Promise<MentionCandidate[]> {
  if (source.on === 'initiative')
    return request<MentionCandidate[]>(`/initiatives/${source.initiativeId}/mention-candidates`);
  const base =
    source.on === 'document'
      ? `/documents/${source.documentId}`
      : `/projects/${encodeURIComponent(source.projectKey)}`;
  const internal = source.on === 'issue' && source.internal ? '&internal=true' : '';
  return request<MentionCandidate[]>(`${base}/mention-candidates?place=${source.place}${internal}`);
}
