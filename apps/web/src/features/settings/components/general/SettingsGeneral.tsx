import { toast } from 'sonner';
import { useTranslations } from 'next-intl';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { usePermissions } from '@/hooks/usePermissions';
import { useUpdateProject } from '@/services/projects.service';
import { PROJECT_NAME_MAX } from '@/utils/projectName';
import AutosaveInput from '@/components/common/fields/AutosaveInput';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import SettingsCard from '@/components/common/page/SettingsCard';
import SettingsSection from '@/components/common/page/SettingsSection';

// The Project block of the General page. The key is shown read-only: it prefixes
// every issue and cannot change.
export default function SettingsGeneral({ project }: { project: ProjectDetail }) {
  const t = useTranslations('settings.general');
  const tCommon = useTranslations('common');
  const { isOwner } = usePermissions();
  const updateProject = useUpdateProject();
  const { key, ref, name, description } = project.project;

  async function save(patch: { name?: string; description?: string }) {
    await updateProject.mutateAsync({ projectKey: ref, patch });
    toast.success(t('saved'));
  }

  return (
    <SettingsSection title={t('project')} description={t('projectHint')}>
      <SettingsCard className="space-y-4 p-4">
        <div className="space-y-1.5">
          <Label htmlFor="project-key">{t('key')}</Label>
          <Input id="project-key" value={key} disabled readOnly />
        </div>
        {isOwner ? (
          <>
            <div className="space-y-1.5">
              <Label htmlFor="project-name">{tCommon('name')}</Label>
              <AutosaveInput
                id="project-name"
                value={name}
                maxLength={PROJECT_NAME_MAX}
                onSave={(next) => save({ name: next })}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="project-description">{tCommon('description')}</Label>
              <AutosaveInput
                id="project-description"
                multiline
                rows={3}
                maxLength={2000}
                value={description}
                valid={() => true}
                onSave={(next) => save({ description: next })}
              />
            </div>
          </>
        ) : (
          <>
            <div className="flex items-center justify-between gap-4">
              <Label>{tCommon('name')}</Label>
              <span dir="auto" className="text-sm text-muted-foreground">
                {name}
              </span>
            </div>
            {description && (
              <div className="space-y-1.5">
                <Label>{tCommon('description')}</Label>
                <p dir="auto" className="text-sm whitespace-pre-wrap text-muted-foreground">
                  {description}
                </p>
              </div>
            )}
            <p className="text-xs text-muted-foreground">{t('ownerOnly')}</p>
          </>
        )}
      </SettingsCard>
    </SettingsSection>
  );
}
