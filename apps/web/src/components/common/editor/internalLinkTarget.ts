import { parseIssueIdentifier, projectRefOf } from '@/utils/paths';

export type InternalLinkTarget =
  | { kind: 'project'; projectKey: string }
  | { kind: 'issueId'; id: number }
  | { kind: 'documentId'; id: number }
  | { kind: 'issue' | 'notes' | 'document' | 'view'; projectKey: string; id: number };

function positiveId(value: string | undefined) {
  if (!value || !/^[1-9]\d*$/.test(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) ? id : null;
}

export function internalLinkTarget(url: URL): InternalLinkTarget | null {
  let parts: string[];
  try {
    parts = url.pathname.replace(/\/$/, '').split('/').slice(1).map(decodeURIComponent);
  } catch {
    return null;
  }
  if (parts.some((part) => /[/\\?#\p{Cc}]/u.test(part))) return null;
  // The paths from before keys were per team — /KEY-42, /issue/:id, /project/KEY/…
  // — name the project by its bare key, which the API still resolves. A key is upper case
  // and a workspace's slug is not, so /acme-12 is that workspace's Home.
  if (parts.length === 1) {
    const match = /^([A-Z].*)-(\d+)$/.exec(parts[0]!);
    const id = positiveId(match?.[2]);
    return match && id ? { kind: 'issue', projectKey: match[1]!, id } : null;
  }
  if (parts[0] === 'issue' && parts.length === 2) {
    const id = positiveId(parts[1]);
    return id ? { kind: 'issueId', id } : null;
  }
  if (parts[0] === 'project') return projectTarget(parts[1], parts.slice(2));
  // A page under Home is read by its id: /acme/-/docs/ops.SYR/9, /acme/-/docs/team/ops/9 and
  // /acme/-/docs/workspace/9. A team's ref can be its id, so /acme/-/docs/team/12 is its Docs home.
  if (parts[1] === '-' && parts[2] === 'docs') {
    const page =
      (parts.length === 5 && parts[3] !== '-' && parts[3] !== 'team') ||
      (parts.length === 6 && parts[3] === 'team');
    const id = page ? positiveId(parts.at(-1)) : null;
    return id ? { kind: 'documentId', id } : null;
  }
  // Only a project ref holds a dot, so no other segment there can name a board's project.
  if (parts[1] === '-' && parts[2] === 'notes') {
    const id = parts.length === 5 && parts[3]!.includes('.') ? positiveId(parts[4]) : null;
    return id ? { kind: 'notes', projectKey: parts[3]!, id } : null;
  }

  // A path starts with the workspace's slug, /acme/ops/MKT/…. A legacy team-first path,
  // /ops/MKT/…, has 'issue' or a key second, which no team slug is.
  const teamFirst = parts[1] === 'issue' || /^[A-Z]/.test(parts[1] ?? '');
  const [teamRef, second, ...rest] = teamFirst ? parts : parts.slice(1);
  if (!teamRef || !second) return null;
  if (second === 'issue' && rest.length === 1) {
    const issue = parseIssueIdentifier(rest[0]!);
    const id = positiveId(issue ? String(issue.sequenceNumber) : undefined);
    return issue && id ? { kind: 'issue', projectKey: projectRefOf(teamRef, issue.key), id } : null;
  }
  if (!/^[A-Z][A-Z0-9]*$/.test(second)) return null;
  return projectTarget(projectRefOf(teamRef, second), rest);
}

function projectTarget(projectKey: string | undefined, rest: string[]): InternalLinkTarget | null {
  if (!projectKey) return null;
  if (rest.length === 0) return { kind: 'project', projectKey };
  if (rest.length !== 2) return null;
  const id = positiveId(rest[1]);
  if (!id) return null;
  switch (rest[0]) {
    case 'issue':
      return { kind: 'issue', projectKey, id };
    case 'notes':
      return { kind: 'notes', projectKey, id };
    case 'docs':
      return { kind: 'document', projectKey, id };
    case 'view':
      return { kind: 'view', projectKey, id };
    default:
      return null;
  }
}
