import TeamMark from '@/components/common/TeamMark';
import DocumentDetailsValue from './DocumentDetailsValue';

export default function DocumentDetailsTeam({ name }: { name: string }) {
  return (
    <DocumentDetailsValue interactive={false}>
      <TeamMark name={name} small />
      <span className="truncate" dir="auto">
        {name}
      </span>
    </DocumentDetailsValue>
  );
}
