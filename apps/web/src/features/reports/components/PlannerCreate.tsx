'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import NewIssueModal from '@/features/issue/components/create/NewIssueModal';
import { useCycleOptionsQuery } from '@/services/cycles.service';
import { useProjectQuery, useProjectsQuery } from '@/services/projects.service';
import Modal from '@/components/common/overlay/Modal';
import { Button } from '@/components/ui/button';
import type { PlannerProject } from '@/lib/api/endpoints/reports';
import type { NewIssueDefaults } from '@/utils/project';

export default function PlannerCreate({
  projects,
  projectId,
  defaults,
  onClose,
  onCreated,
}: {
  projects: PlannerProject[];
  projectId?: number;
  defaults: NewIssueDefaults;
  onClose: () => void;
  onCreated: () => void;
}) {
  const t = useTranslations('reports.planner');
  const [picked, setPicked] = useState(
    projects.find((project) => project.id === projectId)?.ref ??
      (projects.length === 1 ? projects[0]!.ref : ''),
  );
  const project = useProjectQuery(picked || null);
  const available = useProjectsQuery().data ?? [];
  const allowed = new Set(projects.map(({ id }) => id));
  const cycles = useCycleOptionsQuery(project.data?.project.cyclesEnabled ? picked : null);
  if (project.data?.permissions.work_items.create) {
    return (
      <NewIssueModal
        key={picked}
        project={{ ...project.data, plannedCycles: cycles.data ?? [] }}
        projectChoices={available
          .filter(({ id }) => allowed.has(id))
          .map((project) => ({ project }))}
        onProjectChange={(id) =>
          setPicked(projects.find((project) => project.id === id)?.ref ?? '')
        }
        defaults={defaults}
        onClose={onClose}
        onCreated={onCreated}
      />
    );
  }
  return (
    <Modal title={t('newTask')} onClose={onClose}>
      <div className="space-y-3 p-4">
        <label className="grid gap-1 text-sm">
          {t('project')}
          <select
            className="h-9 rounded-md border bg-background px-2"
            value={picked}
            onChange={(e) => setPicked(e.target.value)}
          >
            <option value="">{t('pickProject')}</option>
            {projects.map(({ id, ref, name }) => (
              <option key={id} value={ref}>
                {name}
              </option>
            ))}
          </select>
        </label>
        {picked &&
          (project.isError || project.data ? (
            <p role="alert">{t('createUnavailable')}</p>
          ) : (
            <p>{t('loading')}</p>
          ))}
        <Button variant="outline" onClick={onClose}>
          {t('cancel')}
        </Button>
      </div>
    </Modal>
  );
}
