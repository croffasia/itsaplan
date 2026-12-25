'use client';

import { useTranslations } from 'next-intl';
import { SectionPreviewBanner } from '@/cloud';
import Modal from '@/components/common/overlay/Modal';
import { SECTION_PREVIEW_CONTENT_CLASS } from '@/components/common/page/SectionPreview';
import SettingsFormsAgentsExample from './SettingsFormsAgentsExample';
import type { ChannelType } from './SettingsFormsCreateMenu';
import SettingsFormsFormExample from './SettingsFormsFormExample';

// What adding a channel opens where no plan has it: the plans that do, over a channel filled in
// as an example.
export default function SettingsFormsLockedDialog({
  type,
  projectName,
  onClose,
}: {
  type: ChannelType;
  projectName: string;
  onClose: () => void;
}) {
  const t = useTranslations('sections.channels');
  return (
    <Modal
      title={t('new')}
      crumb={t(`types.${type}`)}
      scope={projectName}
      description={t(`typeHints.${type}`)}
      wide={type === 'form' ? '2xl' : true}
      onClose={onClose}
    >
      <SectionPreviewBanner feature="forms" className="mb-5 shrink-0" />
      <div aria-hidden className={SECTION_PREVIEW_CONTENT_CLASS}>
        {type === 'form' ? <SettingsFormsFormExample /> : <SettingsFormsAgentsExample />}
      </div>
    </Modal>
  );
}
