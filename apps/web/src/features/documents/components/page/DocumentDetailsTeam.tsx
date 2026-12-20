import { useTranslations } from 'next-intl';
import TeamMark from '@/components/common/TeamMark';
import DocumentDetailsValue from './DocumentDetailsValue';

// The page's team. On a page of the team's own Docs it opens the move picker for someone who may
// move the page.
export default function DocumentDetailsTeam({
  name,
  image,
  onMove,
}: {
  name: string;
  image: string | null;
  onMove?: () => void;
}) {
  const t = useTranslations('documents');
  return (
    <DocumentDetailsValue interactive={Boolean(onMove)} title={t('moveTo')} onClick={onMove}>
      <TeamMark name={name} image={image} small />
      <span className="truncate" dir="auto">
        {name}
      </span>
    </DocumentDetailsValue>
  );
}
