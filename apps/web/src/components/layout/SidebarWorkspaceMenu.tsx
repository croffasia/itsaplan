import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Settings2, Users } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { WorkspaceRailActions } from '@/cloud';
import type { Project } from '@/lib/api/endpoints/projects';
import { useCurrentWorkspace } from '@/hooks/useCurrentWorkspace';
import { useSidebarFlyoutSide } from '@/hooks/useSidebarSide';
import { useWorkspacesQuery } from '@/services/workspaces.service';
import { homePath, workspacePath } from '@/utils/paths';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useSidebar } from '@/components/ui/sidebar';
import SidebarWorkspaceRow from '@/components/layout/SidebarWorkspaceRow';
import SidebarWorkspaceTile from '@/components/layout/SidebarWorkspaceTile';
import { useManageTeamsHref } from './hooks/useManageTeamsHref';

// The menu of the workspace tile: the workspaces, each opening its home, a new one, then the
// teams and the settings of the workspace the page is in. The teams link opens the team of the
// open project when there is one.
export default function SidebarWorkspaceMenu({ project }: { project?: Project }) {
  const t = useTranslations('nav');
  const router = useRouter();
  const { isMobile } = useSidebar();
  const side = useSidebarFlyoutSide();
  const workspaces = useWorkspacesQuery().data ?? [];
  const current = useCurrentWorkspace();
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const teamsHref = useManageTeamsHref(project);

  return (
    <Popover modal={isMobile} open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <SidebarWorkspaceTile workspace={current} />
      </PopoverTrigger>
      <PopoverContent
        side={isMobile ? 'bottom' : side}
        align="start"
        collisionPadding={8}
        aria-label={t('projectPicker.workspaces')}
        className="flex w-64 flex-col gap-0.5 p-1"
      >
        <p className="px-2 pt-1 pb-1.5 text-xs text-muted-foreground">
          {t('projectPicker.workspaces')}
        </p>
        {workspaces.map((entry) => (
          <SidebarWorkspaceRow
            key={entry.id}
            workspace={entry}
            active={entry.id === current?.id}
            // The sidebar counts the unread of the workspace the page is in, so its row shows none.
            counted={entry.id !== current?.id}
            onPick={() => {
              close();
              router.push(homePath(entry.slug));
            }}
          />
        ))}
        <WorkspaceRailActions variant="row" />
        <div className="-mx-1 my-1 h-px bg-border" />
        <Button asChild variant="ghost" size="sm" className="justify-start font-normal">
          <Link href={teamsHref} onClick={close}>
            <Users />
            {t('manageTeams')}
          </Link>
        </Button>
        {current?.role && (
          <Button asChild variant="ghost" size="sm" className="justify-start font-normal">
            <Link href={workspacePath(current.slug, 'info')} onClick={close}>
              <Settings2 />
              {t('projectPicker.workspaceSettings')}
            </Link>
          </Button>
        )}
      </PopoverContent>
    </Popover>
  );
}
