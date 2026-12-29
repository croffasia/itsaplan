'use client';

import { FileText, SquareDashedText } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { SectionPreviewBanner } from '@/cloud';
import { useShellRoute } from '@/hooks/useShellRoute';
import PageHeader from '@/components/common/page/PageHeader';
import DocumentTopBar from '../DocumentTopBar';
import DocumentsCrumbs from '../DocumentsCrumbs';
import DocumentTemplatesPreviewGroup from './DocumentTemplatesPreviewGroup';

// The templates of a workspace as the hosted build and Pro keep them: the page templates a new
// page starts from and the blocks "/" puts into a page, each with the plans that include it.
export default function DocumentTemplatesPreview() {
  const t = useTranslations('sections.previews.documentTemplates');
  const spaceKey = useShellRoute().projectKey ?? '';

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <DocumentTopBar>
        <DocumentsCrumbs spaceKey={spaceKey} current={t('title')} />
      </DocumentTopBar>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="slide-in-from-bottom-1.5 flex animate-in flex-col gap-10 px-4 pt-4 pb-24 fade-in-0 max-md:gap-8 sm:px-6 sm:pt-6 lg:px-7 lg:pt-7">
          <div className="flex flex-col gap-4">
            <PageHeader
              className="mb-0"
              title={t('title')}
              description={t('description')}
              docs="page-templates"
            />
            <SectionPreviewBanner feature="document-templates" />
          </div>
          <DocumentTemplatesPreviewGroup
            title={t('pages')}
            text={t('pagesText')}
            plans={t('pagesPlans')}
            icon={FileText}
            samples={[t('samples.meeting'), t('samples.brief'), t('samples.postmortem')]}
          />
          <DocumentTemplatesPreviewGroup
            title={t('blocks')}
            text={t('blocksText')}
            plans={t('blocksPlans')}
            icon={SquareDashedText}
            samples={[t('samples.decision'), t('samples.risks'), t('samples.checklist')]}
          />
        </div>
      </div>
    </div>
  );
}
