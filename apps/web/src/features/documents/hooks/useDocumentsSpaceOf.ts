import { useShell } from '@/context/shellContext';
import { useCurrentWorkspace } from '@/hooks/useCurrentWorkspace';
import { parseSpaceKey, type DocumentSpaceKey } from '@/lib/api/endpoints/documents';
import { useTeamsQuery } from '@/services/teams.service';
import type { DocumentsSpace } from '../context/documentSpace';
import { useDocumentSpaceSettingsQuery } from '../services/documents.service';
import { projectSpaceOf, spaceAccessOf } from '../utils/documentSpace';

// The space a screen shows, by its key. A project's comes from the Shell, which loads the project
// while its screen is open; a team's own or the workspace's from its settings, with the people
// who read it. `ready` turns true once the screen may render; `space` is null then for a space
// the user cannot read.
export function useDocumentsSpaceOf(key: DocumentSpaceKey | null): {
  space: DocumentsSpace | null;
  ready: boolean;
} {
  const shell = useShell().project;
  const workspace = useCurrentWorkspace();
  const teams = useTeamsQuery().data;
  const parsed = key === null ? null : parseSpaceKey(key);
  const settings = useDocumentSpaceSettingsQuery(
    key ?? '',
    parsed !== null && parsed.kind !== 'project',
  );
  if (key === null || parsed === null) return { space: null, ready: true };
  if (parsed.kind === 'project') {
    const loaded = shell?.project.ref === key ? shell : null;
    return {
      space: loaded && workspace ? projectSpaceOf(loaded, workspace.id) : null,
      ready: loaded !== null && workspace !== undefined,
    };
  }
  if (settings.isPending || !workspace || (parsed.kind === 'team' && !teams)) {
    return { space: null, ready: false };
  }
  const team = parsed.kind === 'team' ? teams?.find(({ id }) => id === parsed.teamId) : null;
  if (!settings.data || team === undefined) return { space: null, ready: true };
  return {
    space: {
      key,
      kind: parsed.kind,
      name: team ? team.name : workspace.name,
      workspaceId: team ? team.workspaceId : workspace.id,
      teamId: team ? team.id : null,
      projectId: null,
      access: spaceAccessOf(settings.data.rights, settings.data.manage),
      people: settings.data.people,
      sharingEnabled: settings.data.sharingEnabled,
    },
    ready: true,
  };
}
