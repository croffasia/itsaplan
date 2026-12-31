import { useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { roles, type MatrixProject } from '@/lib/api/endpoints/responsibilities';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogHeader,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Switch } from '@/components/ui/switch';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { settingsPath } from '@/utils/paths';
import { useSaveResponsibilities } from '../services/responsibilities.service';
import MatrixSelect from './MatrixSelect';

export default function MatrixSettings({
  projects,
  workspaceId,
  initial,
  close,
}: {
  projects: MatrixProject[];
  workspaceId: number;
  initial: MatrixProject;
  close: () => void;
}) {
  const t = useTranslations('responsibilities');
  const c = useTranslations('common');
  const ws = useWorkspaceSlug();
  const save = useSaveResponsibilities(workspaceId);
  const [source, setSource] = useState(initial);
  const id = source.id;
  const project = projects.find((p) => p.id === id && p.canConfigure);
  const [config, setConfig] = useState(initial.config);
  if (!project) return null;
  const stale =
    JSON.stringify(project.config) !== JSON.stringify(source.config) ||
    JSON.stringify(project.fields) !== JSON.stringify(source.fields);
  const selected = roles.flatMap((role) => config[role] ?? []);
  const valid =
    !config.enabled ||
    (selected.length > 0 &&
      selected.every((fieldId) => project.fields.some((f) => f.id === fieldId)));
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !save.isPending) close();
      }}
    >
      <DialogContent className="max-h-[90svh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t('configure')}</DialogTitle>
          <DialogDescription>{t('setup')}</DialogDescription>
        </DialogHeader>
        <MatrixSelect
          label={t('project')}
          value={String(id)}
          options={projects.map((p) => [String(p.id), p.name + ' · ' + p.ref])}
          onChange={(value) => {
            const next = projects.find((p) => p.id === Number(value));
            if (next) {
              setSource(next);
              setConfig(next.config);
            }
          }}
        />
        <label className="flex items-center gap-2 text-sm">
          <Switch
            checked={config.enabled}
            onCheckedChange={(enabled) => setConfig({ ...config, enabled })}
          />
          {c('enabled')}
        </label>
        {config.enabled && (
          <>
            <MatrixSelect
              label={t('framework')}
              value={config.framework}
              options={[
                ['RACI', 'RACI'],
                ['ROCI', 'ROCI'],
              ]}
              onChange={(value) =>
                setConfig({ ...config, framework: value === 'ROCI' ? 'ROCI' : 'RACI' })
              }
            />
            <div className="grid gap-3 sm:grid-cols-2">
              {roles.map((role) => (
                <MatrixSelect
                  key={role}
                  label={t(role === 'owner' && config.framework === 'RACI' ? 'accountable' : role)}
                  empty={t('unmapped')}
                  value={String(config[role] ?? '')}
                  options={project.fields
                    .filter(
                      (field) =>
                        (role !== 'owner' || field.fieldType === 'member') &&
                        (field.id === config[role] || !selected.includes(field.id)),
                    )
                    .map((field) => [String(field.id), field.name])}
                  onChange={(value) =>
                    setConfig({ ...config, [role]: value ? Number(value) : null })
                  }
                />
              ))}
            </div>
            <Link
              className="text-sm text-primary underline underline-offset-4"
              href={settingsPath(ws, project.ref, 'custom-fields')}
            >
              {t('fields')}
            </Link>
          </>
        )}
        {stale && (
          <p role="alert" className="text-sm text-destructive">
            {t('changed')}
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={close} disabled={save.isPending}>
            {c('cancel')}
          </Button>
          <Button
            disabled={stale || !valid || save.isPending}
            onClick={() =>
              save.mutate(
                { ref: project.ref, config, previous: source.config },
                {
                  onSuccess: () => {
                    toast.success(t('saved'));
                    close();
                  },
                },
              )
            }
          >
            {save.isPending ? c('saving') : c('save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
