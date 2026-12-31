import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  roles,
  type MatrixProject,
  type Responsibility,
} from '@/lib/api/endpoints/responsibilities';
import { emptyFilters, type Filters } from '../utils/matrix';
import MatrixSelect from './MatrixSelect';

export default function MatrixFilters({
  projects,
  filters,
  onChange,
}: {
  projects: MatrixProject[];
  filters: Filters;
  onChange: (value: Filters) => void;
}) {
  const t = useTranslations('responsibilities');
  const c = useTranslations('common');
  const members = new Map<string, string>();
  const initiatives = new Map<string, string>();
  const statuses = new Set<string>();
  for (const project of projects) {
    for (const member of project.members) members.set(member.id, member.name);
    for (const issue of project.issues) {
      if (issue.initiative) initiatives.set(String(issue.initiative.id), issue.initiative.title);
      statuses.add(issue.status);
    }
  }
  const any = t('any');
  return (
    <div className="mb-4 space-y-3">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
        <MatrixSelect
          label={t('project')}
          value={filters.project}
          empty={any}
          options={projects.map((p) => [String(p.id), p.name + ' · ' + p.ref])}
          onChange={(project) => onChange({ ...filters, project })}
        />
        <MatrixSelect
          label={c('member')}
          value={filters.member}
          empty={any}
          options={[...members]}
          onChange={(member) => onChange({ ...filters, member })}
        />
        <MatrixSelect
          label={t('role')}
          value={filters.role}
          empty={any}
          options={roles.map((role) => [role, t(role === 'owner' ? 'outcome' : role)])}
          onChange={(role) => onChange({ ...filters, role: role as Responsibility | '' })}
        />
        <MatrixSelect
          label={t('initiative')}
          value={filters.initiative}
          empty={any}
          options={[...initiatives]}
          onChange={(initiative) => onChange({ ...filters, initiative })}
        />
        <MatrixSelect
          label={t('status')}
          value={filters.status}
          empty={any}
          options={[...statuses].map((status) => [status, status])}
          onChange={(status) => onChange({ ...filters, status })}
        />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Input
          className="h-8 sm:max-w-xs"
          placeholder={c('search')}
          aria-label={c('search')}
          value={filters.search}
          onChange={(e) => onChange({ ...filters, search: e.target.value })}
        />
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={filters.gaps}
            onChange={(e) => onChange({ ...filters, gaps: e.target.checked })}
          />
          {t('gaps')}
        </label>
        <Button variant="ghost" size="sm" onClick={() => onChange(emptyFilters)}>
          {c('clearAll')}
        </Button>
      </div>
    </div>
  );
}
