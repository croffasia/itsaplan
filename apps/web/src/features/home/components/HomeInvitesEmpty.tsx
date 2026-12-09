import { ChevronRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useProjectsQuery } from '@/services/projects.service';
import { useTeamsQuery } from '@/services/teams.service';
import { useWorkspacesQuery } from '@/services/workspaces.service';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import HomeAccessWorkspace from './HomeAccessWorkspace';
import HomeEmpty from './HomeEmpty';

// The invitations tab with none waiting, and, folded under it, where the user already works:
// each workspace folded over its teams, each team over its open projects.
export default function HomeInvitesEmpty() {
  const t = useTranslations('home.invites');
  const workspaces = useWorkspacesQuery().data ?? [];
  const teams = useTeamsQuery().data ?? [];
  const projects = (useProjectsQuery().data ?? []).filter((one) => one.archivedAt == null);

  return (
    <div className="flex flex-col">
      <HomeEmpty text={t('empty')} />
      {workspaces.length > 0 && (
        <Collapsible className="rounded-xl bg-muted/40">
          <CollapsibleTrigger className="group/access flex h-11 w-full items-center justify-between gap-2 rounded-xl px-4 text-sm font-medium transition-colors duration-150 hover:bg-muted/70 focus-visible:bg-muted/70 focus-visible:outline-none">
            {t('access')}
            <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform duration-150 ease-out group-data-[state=open]/access:rotate-90 rtl:-scale-x-100" />
          </CollapsibleTrigger>
          <CollapsibleContent>
            <ul className="flex flex-col gap-1 px-1 pb-2">
              {workspaces.map((workspace) => (
                <HomeAccessWorkspace
                  key={workspace.id}
                  workspace={workspace}
                  teams={teams.filter((team) => team.workspaceId === workspace.id)}
                  projects={projects}
                />
              ))}
            </ul>
          </CollapsibleContent>
        </Collapsible>
      )}
    </div>
  );
}
