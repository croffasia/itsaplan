import { useTranslations } from 'next-intl';
import type { IssueRef } from '@/lib/api/endpoints/issues';
import type { ShellRoute } from '@/hooks/useShellRoute';
import { useHomeNavSections } from '@/hooks/useHomeNavSections';
import { useSettingsSectionText } from '@/hooks/useSectionLabels';
import { useProjectSections } from '@/hooks/useSettingsNavGroups';
import CycleBreadcrumb from '@/components/layout/CycleBreadcrumb';
import InitiativeBreadcrumb from '@/components/layout/InitiativeBreadcrumb';
import NoteBoardBreadcrumb from '@/components/layout/NoteBoardBreadcrumb';
import NoteBoardProjectBreadcrumb from '@/components/layout/NoteBoardProjectBreadcrumb';
import IssueBreadcrumb from '@/components/layout/IssueBreadcrumb';
import SettingsBreadcrumb from '@/components/layout/SettingsBreadcrumb';

// The header title: a breadcrumb on an issue, initiative, cycle, note board or project settings
// page, otherwise the page's own label.
export default function ShellHeaderTitle({
  route,
  projectName,
  issueIdentifier,
  issueId,
  issueAncestors,
}: {
  route: ShellRoute;
  projectName: string;
  issueIdentifier: string | null;
  issueId: number | null;
  issueAncestors: IssueRef[];
}) {
  const t = useTranslations('nav');
  const sectionText = useSettingsSectionText();
  const sections = useProjectSections();
  const homeSections = useHomeNavSections().sections;

  // The label on the pages that have no breadcrumb. An /agents/:section route names its section.
  function pageLabel(): string {
    const { sub, section, aiTeamSection } = route;
    const known = (slug: string) => sections.some((s) => s.slug === slug);
    if (route.home) {
      if (sub === 'api') return t('api');
      return homeSections.find((s) => s.slug === sub)?.label ?? t('home');
    }
    if (section) return known(section) ? sectionText(section).label : t('projectSettings');
    if (sub === 'members') return t('members');
    if (sub === 'public') return t('public');
    if (sub === 'trash') return t('trash');
    if (sub === 'dashboards') return t('dashboards');
    if (sub === 'initiatives') return t('initiatives');
    if (sub === 'cycles') return t('cycles');
    if (aiTeamSection) return known(aiTeamSection) ? sectionText(aiTeamSection).label : t('aiTeam');
    if (sub && sections.some((s) => s.group === 'work' && s.slug === sub)) {
      return sectionText(sub).label;
    }
    if (sub === 'agents') return t('aiAgents');
    return projectName;
  }

  if (route.routeIssueSeq != null) {
    return (
      <IssueBreadcrumb
        projectKey={route.projectKey}
        projectName={projectName}
        identifier={issueIdentifier}
        issueId={issueId}
        ancestors={issueAncestors}
      />
    );
  }
  if (route.routeInitiativeId != null) {
    return (
      <InitiativeBreadcrumb projectKey={route.projectKey} initiativeId={route.routeInitiativeId} />
    );
  }
  if (route.noteBoard) {
    return route.home ? (
      <NoteBoardBreadcrumb
        projectRef={route.noteBoard.projectRef}
        boardId={route.noteBoard.boardId}
      />
    ) : (
      <NoteBoardProjectBreadcrumb
        projectRef={route.noteBoard.projectRef}
        boardId={route.noteBoard.boardId}
      />
    );
  }
  if (route.routeCycleId != null) {
    return <CycleBreadcrumb projectKey={route.projectKey} cycleId={route.routeCycleId} />;
  }
  if (route.section && route.projectKey) {
    return <SettingsBreadcrumb projectKey={route.projectKey} label={pageLabel()} />;
  }
  return <>{pageLabel()}</>;
}
