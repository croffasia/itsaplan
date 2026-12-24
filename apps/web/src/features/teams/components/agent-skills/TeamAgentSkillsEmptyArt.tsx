import { BookText, FileUp, PenLine } from 'lucide-react';
import EmptyArtIcon from '@/components/common/EmptyArtIcon';

// The pages of a skill library: one written by hand, one uploaded, and the one an agent opened.
export default function TeamAgentSkillsEmptyArt() {
  return (
    <>
      <g className="fill-card stroke-muted-foreground/40">
        <rect x="35.5" y="19.5" width="43" height="55" rx="7" transform="rotate(-7 57 47)" />
        <rect x="113.5" y="19.5" width="43" height="55" rx="7" transform="rotate(7 135 47)" />
      </g>
      <EmptyArtIcon icon={PenLine} cx={52} cy={37} />
      <EmptyArtIcon icon={FileUp} cx={140} cy={37} />
      <rect className="fill-primary" x="70" y="8" width="52" height="68" rx="9" />
      <EmptyArtIcon icon={BookText} cx={96} cy={27} size={18} className="text-primary-foreground" />
      <path
        className="stroke-primary-foreground/50"
        strokeWidth="3"
        strokeLinecap="round"
        d="M82 46H110M82 55H110M82 64H98"
      />
    </>
  );
}
