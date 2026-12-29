import { useWorkspacesQuery } from '@/services/workspaces.service';
import WorkspaceMark from '@/components/common/WorkspaceMark';

// The workspace a shared skill belongs to, in the header of the skill's dialog. The dialog can
// be opened on a team's page, whose team would stand there otherwise.
export default function SkillWorkspaceName({ workspaceId }: { workspaceId: number }) {
  const workspace = useWorkspacesQuery().data?.find((one) => one.id === workspaceId);
  return (
    <span className="flex min-w-0 items-center gap-2 leading-5">
      {workspace && (
        <>
          <WorkspaceMark
            name={workspace.name}
            color={workspace.color}
            image={workspace.image}
            className="size-4.5 text-[8px]"
          />
          <span dir="auto" className="truncate">
            {workspace.name}
          </span>
        </>
      )}
    </span>
  );
}
