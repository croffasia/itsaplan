import { useTranslations } from 'next-intl';
import DocumentsProjectKey from '../DocumentsProjectKey';
import DocumentDetailsValue from './DocumentDetailsValue';

// The page's project, which opens the move picker for someone who may move the page.
export default function DocumentDetailsProject({
  projectRef,
  name,
  onMove,
}: {
  projectRef: string;
  name: string;
  onMove?: () => void;
}) {
  const t = useTranslations('documents');
  return (
    <DocumentDetailsValue interactive={Boolean(onMove)} title={t('moveTo')} onClick={onMove}>
      <DocumentsProjectKey projectKey={projectRef} />
      <span className="truncate" dir="auto">
        {name}
      </span>
    </DocumentDetailsValue>
  );
}
