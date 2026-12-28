import type { GitProviderConnection } from '@/lib/api/endpoints/git';
import TeamGitConnectionRow from './TeamGitConnectionRow';

export default function TeamGitConnections({
  teamId,
  connections,
}: {
  teamId: number;
  connections: GitProviderConnection[];
}) {
  return (
    <div className="divide-y">
      {connections.map((connection) => (
        <TeamGitConnectionRow key={connection.id} teamId={teamId} connection={connection} />
      ))}
    </div>
  );
}
