import type { ComponentProps } from 'react';
import { useTranslations } from 'next-intl';
import type { WorkspaceSummary } from '@/lib/api/endpoints/workspaces';
import { BrandMark, useBrand } from '@/cloud';
import WorkspaceMark from '@/components/common/WorkspaceMark';

// The button at the top of the rail: the tile of the workspace the page is in, opening the
// workspace menu.
export default function SidebarWorkspaceTile({
  workspace,
  ...props
}: ComponentProps<'button'> & { workspace?: WorkspaceSummary }) {
  const t = useTranslations('nav');
  const tw = useTranslations('teams.workspace');
  const brand = useBrand();
  let label = t('projects');
  if (workspace?.locked) label = tw('locked.named', { name: workspace.name });
  else if (workspace) label = workspace.name;

  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      {...props}
      className="flex size-9 shrink-0 rounded-md outline-none hover:opacity-90 focus-visible:ring-2 focus-visible:ring-sidebar-ring data-[state=open]:ring-2 data-[state=open]:ring-sidebar-ring data-[state=open]:ring-offset-2 data-[state=open]:ring-offset-sidebar"
    >
      {workspace ? (
        <WorkspaceMark
          name={workspace.name}
          color={workspace.color}
          image={workspace.image}
          locked={workspace.locked}
          className="size-9 text-sm"
        />
      ) : (
        brand.mark && <BrandMark className="size-9 text-sidebar-foreground" />
      )}
    </button>
  );
}
