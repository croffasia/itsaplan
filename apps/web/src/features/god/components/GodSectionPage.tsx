import type { ReactNode } from 'react';
import { GodSectionExtras } from '@/cloud';
import { useGodSectionText } from '@/hooks/useSectionLabels';
import SectionPageView from '@/components/common/page/SectionPageView';

// The documentation of the core's sections. A section the hosted build adds passes its own `docs`.
const DOCS: Record<string, string> = {
  'audit-log': 'audit-log',
  authentication: 'authentication',
  'auth-provider': 'authentication#google-and-openid-connect',
  email: 'god-mode#email',
  jobs: 'god-mode#background-jobs',
  scim: 'scim',
  storage: 'god-mode#storage',
};

// The chrome shared by every god section page: title and description taken from the
// section entry, and below the content what the hosted build adds to the section. The
// directory pages pass a `widthClassName` that spans the whole shell, because their
// tables are wide.
export default function GodSectionPage({
  slug,
  docs = DOCS[slug],
  actions,
  toolbar,
  widthClassName,
  children,
}: {
  slug: string;
  docs?: string;
  actions?: ReactNode;
  toolbar?: ReactNode;
  widthClassName?: string;
  children: ReactNode;
}) {
  const section = useGodSectionText().section(slug);
  return (
    <SectionPageView
      title={section.label}
      description={section.description}
      docs={docs}
      widthClassName={widthClassName}
      actions={actions}
      toolbar={toolbar}
    >
      {children}
      <GodSectionExtras slug={slug} />
    </SectionPageView>
  );
}
