import { useRouter } from 'next/navigation';
import {
  Building2,
  CirclePlay,
  LayoutGrid,
  ListChecks,
  MessagesSquare,
  Plus,
  SquarePlus,
  Navigation2,
} from 'lucide-react';
import type { Project } from '@/lib/api/endpoints/projects';
import { useTranslations } from 'next-intl';
import { VIEWS, type WorkItemsView } from '@/utils/viewTypes';
import { byKey } from '@/utils/messageKey';
import { usePermissions } from '@/hooks/usePermissions';
import { useCurrentWorkspace } from '@/hooks/useCurrentWorkspace';
import { useWorkspacesQuery } from '@/services/workspaces.service';
import { homePath } from '@/utils/paths';
import { useHotkeyFormatter } from '@/context/useHotkeys';
import type { Command, CommandSection } from '@/utils/commands';
import WorkspaceMark from '@/components/common/WorkspaceMark';

// The commands that are not tied to one issue: the work items board controls
// (shown only while the board is open), the general project commands, the projects of
// the current workspace and the workspaces to switch to, each opening on its home page.
// The handlers come from the Shell, which owns the overlays.
export function useAppCommands({
  hasProject,
  initiativesEnabled,
  onBoard,
  view,
  projects,
  currentProjectKey,
  onViewChange,
  onNewIssue,
  onSelectAll,
  onNewInitiative,
  onNewProject,
  onSelectProject,
  onToggleChat,
  onToggleRuns,
}: {
  hasProject: boolean;
  initiativesEnabled: boolean;
  // True on the work items routes, where the layout and selection commands apply.
  onBoard: boolean;
  view: WorkItemsView;
  projects: Project[];
  currentProjectKey: string | null;
  onViewChange: (view: WorkItemsView) => void;
  onNewIssue: () => void;
  onSelectAll: () => void;
  onNewInitiative: () => void;
  // null when the user manages no team, so has nowhere to create a project.
  onNewProject: (() => void) | null;
  onSelectProject: (key: string) => void;
  onToggleChat: () => void;
  onToggleRuns: () => void;
}): {
  board: CommandSection | null;
  general: CommandSection | null;
  projects: CommandSection | null;
  workspaces: CommandSection | null;
} {
  const router = useRouter();
  const workspace = useCurrentWorkspace();
  const workspaces = useWorkspacesQuery().data ?? [];
  const t = useTranslations('display');
  const tPalette = useTranslations('palette');
  const layout = byKey(useTranslations('display.layouts'));
  const { can } = usePermissions();
  const hotkey = useHotkeyFormatter();

  const boardItems: Command[] = [];
  if (hasProject && onBoard) {
    for (const { value, icon: Icon, hotkey: id } of VIEWS) {
      boardItems.push({
        id: `board.view.${value}`,
        label: t('layoutCommand', { layout: layout(value) }),
        icon: <Icon />,
        keywords: 'view layout switch',
        shortcut: hotkey(id) ?? undefined,
        checked: value === view,
        run: () => onViewChange(value),
      });
    }
    // The calendar selects only its unscheduled issues, which "Select all issues"
    // would misname; Mod+A still does that there.
    if (view !== 'calendar') {
      boardItems.push({
        id: 'board.select-all',
        label: tPalette('selectAllIssues'),
        icon: <ListChecks />,
        keywords: 'selection multi',
        shortcut: hotkey('board.select-all') ?? undefined,
        run: onSelectAll,
      });
    }
  }

  const generalItems: Command[] = [];
  if (hasProject && can('work_items', 'create')) {
    generalItems.push({
      id: 'general.new-issue',
      label: tPalette('newIssue'),
      icon: <Plus />,
      keywords: 'create add task',
      shortcut: hotkey('issue.new') ?? undefined,
      run: onNewIssue,
    });
  }
  if (hasProject && initiativesEnabled && can('initiatives', 'create')) {
    generalItems.push({
      id: 'general.new-initiative',
      label: tPalette('newInitiative'),
      icon: <Navigation2 />,
      keywords: 'create add goal',
      shortcut: hotkey('initiative.new') ?? undefined,
      run: onNewInitiative,
    });
  }
  if (hasProject && can('ai_agents', 'read')) {
    generalItems.push({
      id: 'general.ai-chat',
      label: tPalette('toggleChat'),
      icon: <MessagesSquare />,
      keywords: 'ai agents chat panel',
      shortcut: hotkey('chat.toggle') ?? undefined,
      run: onToggleChat,
    });
    generalItems.push({
      id: 'general.agent-runs',
      label: tPalette('toggleRuns'),
      icon: <CirclePlay />,
      keywords: 'ai agents runs queue history panel',
      shortcut: hotkey('runs.toggle') ?? undefined,
      run: onToggleRuns,
    });
  }
  if (onNewProject) {
    generalItems.push({
      id: 'general.new-project',
      label: tPalette('newProject'),
      icon: <SquarePlus />,
      keywords: 'create add',
      shortcut: hotkey('project.new') ?? undefined,
      run: onNewProject,
    });
  }

  const projectItems: Command[] = projects
    .filter((p) => !p.isHidden && p.workspaceSlug === workspace?.slug)
    .map((p) => ({
      id: `project.switch.${p.ref}`,
      label: p.name,
      icon: <LayoutGrid />,
      keywords: `switch project ${p.key}`,
      checked: p.ref === currentProjectKey,
      run: () => onSelectProject(p.ref),
    }));

  // A single workspace has nothing to switch to.
  const workspaceItems: Command[] =
    workspaces.length > 1
      ? workspaces
          .filter((w) => !w.locked)
          .map((w) => ({
            id: `workspace.switch.${w.id}`,
            label: w.name,
            icon: (
              <WorkspaceMark
                name={w.name}
                color={w.color}
                image={w.image}
                icon={<Building2 />}
                className="size-4 rounded-[4px] text-[9px]"
              />
            ),
            keywords: 'switch workspace home',
            checked: w.id === workspace?.id,
            run: () => router.push(homePath(w.slug)),
          }))
      : [];

  return {
    board:
      boardItems.length > 0 ? { id: 'board', heading: tPalette('board'), items: boardItems } : null,
    general:
      generalItems.length > 0
        ? { id: 'general', heading: tPalette('commands'), items: generalItems }
        : null,
    projects:
      projectItems.length > 0
        ? { id: 'projects', heading: tPalette('switchProject'), items: projectItems }
        : null,
    workspaces:
      workspaceItems.length > 0
        ? { id: 'workspaces', heading: tPalette('switchWorkspace'), items: workspaceItems }
        : null,
  };
}
