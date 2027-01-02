import { ChartNoAxesCombined } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import ManagementReport from './ManagementReport';

export default function ManagementDialog({ project }: { project: ProjectDetail }) {
  const t = useTranslations('dashboards.management');
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" aria-label={t('title')} title={t('title')}>
          <ChartNoAxesCombined />
          <span className="hidden md:inline">{t('title')}</span>
        </Button>
      </DialogTrigger>
      <DialogContent
        aria-describedby={undefined}
        className="max-h-[90dvh] grid-cols-1 overflow-y-auto p-4 sm:max-w-6xl sm:p-6"
      >
        <DialogHeader className="pe-8 text-start sm:text-start">
          <DialogTitle>
            {t('title')} · <bdi>{project.project.name}</bdi>
          </DialogTitle>
        </DialogHeader>
        <ManagementReport project={project} />
      </DialogContent>
    </Dialog>
  );
}
