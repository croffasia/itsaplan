import { useFormatter, useTranslations } from 'next-intl';
import type { SkillListItem } from '@/lib/api/endpoints/agentSkills';

// Says where the skills with the same text are, then where those with only the same name are.
// `inWorkspace` is for the workspace's page, which counts the teams.
export function useCopyLabels(inWorkspace: boolean) {
  const t = useTranslations('teams.skills');
  const format = useFormatter();

  return (skill: SkillListItem): string[] => {
    const others = skill.copies.filter((copy) => copy.id !== skill.id);
    const same = others.filter((copy) => copy.sameContent);
    const named = others.filter((copy) => !copy.sameContent);
    const teamCount = (copies: typeof others) => new Set(copies.map((copy) => copy.teamId)).size;
    const labels: string[] = [];

    if (same.length > 0) {
      let place = t('duplicateInTeam');
      if (skill.teamId != null) place = t('duplicateInWorkspace');
      else if (inWorkspace) place = t('duplicateInTeams', { count: teamCount(same) });
      const names = [...new Set(same.map((copy) => copy.name))].filter((n) => n !== skill.name);
      labels.push(
        names.length > 0 ? t('duplicateNamed', { place, names: format.list(names) }) : place,
      );
    }
    if (named.length > 0) {
      if (skill.teamId != null) labels.push(t('sameNameInWorkspace'));
      else if (inWorkspace) labels.push(t('sameNameInTeams', { count: teamCount(named) }));
      else labels.push(t('sameNameInTeam'));
    }
    return labels;
  };
}
