'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import LegacyRedirect, { type LegacyLists } from '@/components/common/LegacyRedirect';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import {
  useAccountPreferencesQuery,
  useUpdateAccountPreferences,
} from '@/services/preferences.service';
import { useWorkspacesQuery } from '@/services/workspaces.service';
import { issuePath, parseIssueIdentifier, workspaceRootPath } from '@/utils/paths';

// The pages of one workspace, under its slug. The workspace is stored on the account as
// the last one opened, so the pages outside a workspace and the app root open it. A first
// segment that names no workspace is the old slug of the workspace just shown, renamed here or
// elsewhere, or a legacy path: a team's (/ops/MKT/…), sent on under the team's workspace, or an
// issue short link (/MKT-42).
export default function WorkspaceRoute({ children }: { children: ReactNode }) {
  const slug = useWorkspaceSlug();
  const pathname = usePathname();
  const { data: workspaces } = useWorkspacesQuery();
  const workspace = workspaces?.find((entry) => entry.slug === slug);
  const [shown, setShown] = useState<{ id: number; slug: string }>();
  if (workspace && (workspace.id !== shown?.id || workspace.slug !== shown.slug)) {
    setShown({ id: workspace.id, slug: workspace.slug });
  }
  const renamed =
    !workspace && shown?.slug === slug
      ? workspaces?.find((entry) => entry.id === shown.id)
      : undefined;
  const prefs = useAccountPreferencesQuery().data;
  const { mutate: savePrefs, isPending: saving } = useUpdateAccountPreferences();

  // A failed save rolls the cache back, which would ask for it again, so the attempted
  // id is not retried.
  const failedId = useRef<number | null>(null);
  const openId = workspace?.id ?? null;
  useEffect(() => {
    if (prefs == null || openId == null || saving) return;
    if (openId === prefs.lastWorkspaceId || openId === failedId.current) return;
    savePrefs({ lastWorkspaceId: openId }, { onError: () => (failedId.current = openId) });
  }, [prefs, openId, saving, savePrefs]);

  // The pages render while the list loads, so they render on the server too. What they do
  // about a project or team they cannot find waits for the list, which may show the path
  // is a legacy one.
  if (workspace || !workspaces) return children;
  return (
    <LegacyRedirect
      resolve={(lists) =>
        renamed
          ? pathname.replace(/^\/[^/]+/, workspaceRootPath(renamed.slug))
          : movedPath(slug, pathname, lists)
      }
    />
  );
}

function movedPath(
  segment: string,
  pathname: string,
  { projects, teams, workspaces }: LegacyLists,
): string | null {
  // A slug is lower case and an identifier is not, so the two never meet.
  const issue = /^[A-Z]/.test(segment) ? parseIssueIdentifier(segment) : null;
  if (issue) {
    const matches = projects.filter((project) => project.key === issue.key);
    if (matches.length !== 1) return null;
    const [only] = matches;
    return issuePath(only.workspaceSlug, only.ref, issue.sequenceNumber);
  }
  const team = teams.find((entry) => entry.ref === segment || String(entry.id) === segment);
  const workspace = team && workspaces.find((entry) => entry.id === team.workspaceId);
  return workspace ? `${workspaceRootPath(workspace.slug)}${pathname}` : null;
}
