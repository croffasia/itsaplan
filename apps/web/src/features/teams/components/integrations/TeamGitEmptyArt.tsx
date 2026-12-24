import { Fragment } from 'react';
import { GitBranch } from 'lucide-react';
import EmptyArtIcon from '@/components/common/EmptyArtIcon';
import GitHostMark from '@/components/common/git/GitHostMark';
import { GIT_CONNECTION_PROVIDERS } from '@/utils/gitProviderConfig';

const STEP = 38;

// The repository hosts as the commits of one line, and a branch off it.
export default function TeamGitEmptyArt() {
  return (
    <>
      <path className="stroke-muted-foreground/60" d="M20 66H172" />
      <path
        className="fill-none stroke-muted-foreground/60"
        d="M58 66C58 40 64 24 80 24H112C128 24 134 40 134 66"
      />
      {GIT_CONNECTION_PROVIDERS.map((host, index) => (
        <Fragment key={host}>
          <circle
            className="fill-card stroke-muted-foreground/40"
            cx={20 + index * STEP}
            cy="66"
            r="13.5"
          />
          <GitHostMark
            host={host}
            x={13 + index * STEP}
            y="59"
            width="14"
            height="14"
            className="text-foreground"
          />
        </Fragment>
      ))}
      <rect className="fill-primary" x="78" y="6" width="36" height="36" rx="9" />
      <EmptyArtIcon
        icon={GitBranch}
        cx={96}
        cy={24}
        size={18}
        className="text-primary-foreground"
      />
    </>
  );
}
