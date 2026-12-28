'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { useTranslations } from 'next-intl';
import type { Workspace } from '@/lib/api/endpoints/workspaces';
import { useUpdateWorkspace, useWorkspaceAvatar } from '@/services/workspaces.service';
import AvatarUpload from '@/components/common/AvatarUpload';
import AutosaveInput from '@/components/common/fields/AutosaveInput';
import ColorField from '@/components/common/fields/ColorField';
import WorkspaceMark from '@/components/common/WorkspaceMark';
import SettingsCard from '@/components/common/page/SettingsCard';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import TeamSlugChangeDialog from '../TeamSlugChangeDialog';

const HEX = /^#[0-9a-f]{6}$/i;

// The name saves when its field loses focus, a colour as soon as it is picked, and the URL from
// its own dialog. The colour tile shows a saved colour, so it is not toasted.
export default function WorkspaceDetailsCard({ workspace }: { workspace: Workspace }) {
  const t = useTranslations('teams.workspace');
  const tTeam = useTranslations('teams.info');
  const tCommon = useTranslations('common');
  const update = useUpdateWorkspace(workspace.id);
  const avatar = useWorkspaceAvatar(workspace.id);
  // The colour typed in the picker until it is a whole hex value.
  const [color, setColor] = useState<string | null>(null);
  const [changingSlug, setChangingSlug] = useState(false);
  const isOwner = workspace.role === 'owner';

  function pickColor(next: string | null) {
    setColor(next);
    if (next !== null && !HEX.test(next)) return;
    if (next === workspace.color) return;
    update.mutate(
      { color: next },
      { onSuccess: () => setColor((typed) => (typed === next ? null : typed)) },
    );
  }

  return (
    <>
      <SettingsCard className="space-y-4 p-4">
        <div className="space-y-1.5">
          <Label>{tCommon('avatar.title')}</Label>
          <AvatarUpload
            preview={
              <WorkspaceMark
                name={workspace.name}
                color={workspace.color}
                image={workspace.image}
                className="size-16 text-lg"
              />
            }
            hasImage={!!workspace.image}
            onUpload={avatar.upload}
            onRemove={avatar.remove}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="workspace-name">{tCommon('name')}</Label>
          <AutosaveInput
            id="workspace-name"
            value={workspace.name}
            maxLength={60}
            onSave={async (name) => {
              await update.mutateAsync({ name });
              toast.success(t('info.saved'));
            }}
          />
        </div>
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-4">
            <Label>{tTeam('slug')}</Label>
            <div className="flex items-center gap-2">
              <span dir="ltr" className="text-sm text-muted-foreground">
                {workspace.slug}
              </span>
              {isOwner && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7"
                  onClick={() => setChangingSlug(true)}
                >
                  {tCommon('change')}
                </Button>
              )}
            </div>
          </div>
          {!isOwner && <p className="text-xs text-muted-foreground">{t('info.slugOwnerOnly')}</p>}
        </div>
        <div className="flex items-center justify-between gap-4">
          <Label>{t('info.color')}</Label>
          <div className="flex items-center gap-3">
            {workspace.color && (
              <Button
                variant="ghost"
                size="sm"
                className="h-7 text-xs text-muted-foreground"
                onClick={() => pickColor(null)}
              >
                {t('info.colorReset')}
              </Button>
            )}
            <ColorField value={color ?? workspace.color ?? ''} onChange={pickColor} />
            <WorkspaceMark
              name={workspace.name}
              color={workspace.color}
              className="size-9 text-sm"
            />
          </div>
        </div>
        <div className="flex items-center justify-between gap-4">
          <Label>{t('info.role')}</Label>
          <Badge variant="secondary" className="font-normal">
            {t(`roles.${workspace.role}`)}
          </Badge>
        </div>
      </SettingsCard>

      {changingSlug && (
        <TeamSlugChangeDialog
          prefix=""
          current={workspace.slug}
          previous={workspace.previousSlug}
          hint={t('info.slugHint')}
          onSave={async (slug) => {
            // WorkspaceRoute moves the page to the new slug.
            await update.mutateAsync({ slug });
            setChangingSlug(false);
            toast.success(t('info.saved'));
          }}
          onClose={() => setChangingSlug(false)}
        />
      )}
    </>
  );
}
