'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { CircleQuestionMarkIcon } from '@animateicons/react/lucide/circle-question-mark-icon';
import { CodeXmlIcon } from '@animateicons/react/lucide/code-xml-icon';
import { ShieldIcon } from '@animateicons/react/lucide/shield-icon';
import { SlidersHorizontalIcon } from '@animateicons/react/lucide/sliders-horizontal-icon';
import { useLocale, useTranslations } from 'next-intl';
import { useSession } from '@/lib/auth-client';
import { useCurrentWorkspace } from '@/hooks/useCurrentWorkspace';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { useGodSectionOn } from '@/hooks/useGodSectionOn';
import { useApiDocsVisibilityQuery } from '@/services/apiDocs.service';
import { useInstanceProblemsQuery } from '@/services/instanceProblems.service';
import { docsUrl } from '@/utils/app';
import { apiDocsPath, workspacePath } from '@/utils/paths';
import SidebarRailButton from '@/components/layout/SidebarRailButton';

// The foot of the rail: the workspace's settings for its admins, God mode for the instance
// owner, marked while god mode lists a configuration problem, the API docs when the owner
// opened them to the user, and the product documentation for everyone.
export default function SidebarRailTools() {
  const t = useTranslations('nav');
  const tCommon = useTranslations('common');
  const locale = useLocale();
  const pathname = usePathname();
  const ws = useWorkspaceSlug();
  const workspace = useCurrentWorkspace();
  const { data: session } = useSession();
  // The session store can already be filled by the time React hydrates, while the server
  // rendered without it. Reading it only after mount keeps the server and the first client
  // render identical, so the God mode entry does not break hydration.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const isGod = mounted && session?.user.role === 'god';
  const showApiDocs = useApiDocsVisibilityQuery().data?.visible === true;
  const problemsOn = useGodSectionOn()?.('problems') === true;
  const problems = useInstanceProblemsQuery(isGod && problemsOn).data ?? [];
  const alert =
    problems.find((problem) => problem.severity === 'critical')?.severity ?? problems[0]?.severity;

  return (
    <div className="mt-auto flex flex-col items-center gap-1">
      {workspace?.role && (
        <SidebarRailButton
          small
          href={workspacePath(workspace.slug, 'info')}
          icon={SlidersHorizontalIcon}
          label={t('projectPicker.workspaceSettings')}
          active={false}
        />
      )}
      {/* The API refuses God mode to anyone else too, so hiding it here is about noise. */}
      {isGod && (
        <SidebarRailButton
          small
          href="/god"
          icon={ShieldIcon}
          label={alert ? t('godModeProblems') : t('godMode')}
          active={false}
          alert={alert}
        />
      )}
      {showApiDocs && (
        <SidebarRailButton
          small
          href={apiDocsPath(ws)}
          icon={CodeXmlIcon}
          label={t('apiDocs')}
          active={pathname === apiDocsPath(ws)}
        />
      )}
      <SidebarRailButton
        small
        external
        href={docsUrl(locale)}
        icon={CircleQuestionMarkIcon}
        label={tCommon('documentation')}
        active={false}
      />
    </div>
  );
}
