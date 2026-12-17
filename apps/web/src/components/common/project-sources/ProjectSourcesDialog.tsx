import { useId, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { useWorkspacesQuery } from '@/services/workspaces.service';
import { useCurrentWorkspace } from '@/hooks/useCurrentWorkspace';
import type { ProjectSources } from '@/utils/projectSources';
import Modal from '@/components/common/overlay/Modal';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import ProjectSourcesAccess from './ProjectSourcesAccess';
import ProjectSourcesPicker from './ProjectSourcesPicker';

export type ProjectSourcesInput = ProjectSources & { name: string; isPrivate?: boolean };

// Creates or changes what shows several projects of one workspace, a board or a Home
// dashboard: its name, its teams and projects and who sees it. A new one is private unless
// the workspace's owner or an admin shares it. Changing who sees an existing `item` makes a
// shared one the caller's own, so `isPrivate` is left out when it did not change. `options`
// stand beside the access choice.
export default function ProjectSourcesDialog({
  title,
  submitLabel,
  namePlaceholder,
  item,
  options,
  busy,
  onSubmit,
  onClose,
}: {
  title: string;
  submitLabel: string;
  namePlaceholder: string;
  item?: ProjectSources & { workspaceId: number; name: string; isPrivate: boolean };
  options?: ReactNode;
  busy: boolean;
  onSubmit: (input: ProjectSourcesInput) => void;
  onClose: () => void;
}) {
  const t = useTranslations('common.projectSources');
  const tCommon = useTranslations('common');
  const nameId = useId();
  const current = useCurrentWorkspace();
  const workspaces = useWorkspacesQuery().data ?? [];
  const workspaceId = item?.workspaceId ?? current?.id ?? null;
  const workspace = workspaces.find((w) => w.id === workspaceId);
  const [name, setName] = useState(item?.name ?? '');
  const [sources, setSources] = useState<ProjectSources>({
    teamIds: item?.teamIds ?? [],
    projectIds: item?.projectIds ?? [],
  });
  const [shared, setShared] = useState(item ? !item.isPrivate : false);
  const ready =
    !!name.trim() && workspaceId != null && sources.teamIds.length + sources.projectIds.length > 0;

  const submit = () =>
    onSubmit({
      name: name.trim(),
      ...sources,
      ...(item?.isPrivate === !shared ? {} : { isPrivate: !shared }),
    });

  return (
    <Modal title={title} onClose={onClose} className="sm:max-w-[520px]">
      <div className="space-y-6">
        <div className="space-y-2">
          <Label htmlFor={nameId}>{tCommon('name')}</Label>
          <Input
            id={nameId}
            value={name}
            placeholder={namePlaceholder}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        {workspaceId != null && (
          <div className="space-y-2">
            <Label>{t('title')}</Label>
            <ProjectSourcesPicker
              key={workspaceId}
              workspaceId={workspaceId}
              value={sources}
              onChange={setSources}
            />
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1">
            {options}
            {workspace?.role != null && (
              <ProjectSourcesAccess shared={shared} onChange={setShared} />
            )}
          </div>
          <div className="ms-auto flex gap-2">
            <Button variant="ghost" onClick={onClose}>
              {tCommon('cancel')}
            </Button>
            <Button disabled={!ready || busy} onClick={submit}>
              {submitLabel}
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
