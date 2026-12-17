import { useTranslations } from 'next-intl';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';

// The name of a person of a cycle report by user id; null is the issues nobody is
// assigned to.
export default function useCyclePerson(project: ProjectDetail) {
  const t = useTranslations('cycles.report');
  const assignees = new Map(project.assignees.map((a) => [a.userId, a.name]));
  return (userId: string | null) =>
    userId ? (assignees.get(userId) ?? t('formerMember')) : t('noAssignee');
}
