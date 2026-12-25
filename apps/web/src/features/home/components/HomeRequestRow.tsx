import Link from 'next/link';
import type { AgentApproval } from '@/lib/api/endpoints/agentApprovals';
import { approvalSubject } from '@/utils/agentApproval';
import { formatDurationShort } from '@/utils/dates';
import { approvalPath } from '@/utils/paths';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import Avatar from '@/components/common/Avatar';
import HomeScopePath from '@/components/common/home-scope/HomeScopePath';

// One request of an agent beside the home lists: the team of its project and how long ago over it,
// the action, and under it the project, the agent and what the action is about.
export default function HomeRequestRow({
  approval,
  paths,
}: {
  approval: AgentApproval;
  paths: Map<number, string[]>;
}) {
  const ws = useWorkspaceSlug();
  const { id, title, agent, project, createdAt } = approval;
  const path = (project && paths.get(project.id)) ?? [];
  const place = path.slice(0, -1);
  const meta = [path.at(-1), agent.name, approvalSubject(approval)].filter(Boolean).join(' · ');
  const age = (
    <span className="shrink-0 text-xs text-muted-foreground">{formatDurationShort(createdAt)}</span>
  );

  return (
    <Link
      href={approvalPath(ws, id)}
      className="flex w-full flex-col gap-1.5 rounded-lg px-3 py-2 text-start text-sm hover:bg-accent focus-visible:bg-accent focus-visible:outline-none"
    >
      {place.length > 0 && (
        <span className="flex w-full items-center gap-3 ps-8.5">
          <HomeScopePath names={place} />
          {age}
        </span>
      )}
      <span className="flex w-full items-start gap-3">
        <Avatar
          name={agent.name}
          image={agent.image}
          aria-hidden
          className="mt-px size-5.5 text-[10px]"
        />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex items-baseline gap-2">
            <span className="min-w-0 flex-1 truncate font-medium">{title}</span>
            {place.length === 0 && age}
          </span>
          <span dir="auto" className="truncate text-xs text-muted-foreground">
            {meta}
          </span>
        </span>
      </span>
    </Link>
  );
}
