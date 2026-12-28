import { CircleDot, File, Globe, List, UserRound } from 'lucide-react';
import EmptyArtIcon from '@/components/common/EmptyArtIcon';

// What a public link opens, by the icons of an issue, a document and a view.
const ROWS = [
  { icon: CircleDot, y: 39, line: 45 },
  { icon: File, y: 54.5, line: 33 },
  { icon: List, y: 70, line: 39 },
];

// A browser with a public address open, and people outside the project who read it.
export default function PublicSharesEmptyArt() {
  return (
    <>
      <path
        className="fill-none stroke-muted-foreground/50"
        strokeDasharray="3 3"
        d="M33 44H49M143 44H159"
      />
      <g className="fill-card stroke-muted-foreground/40">
        <rect x="49.5" y="4.5" width="93" height="79" rx="9.5" />
        <circle cx="21.5" cy="44" r="11.5" />
        <circle cx="170.5" cy="44" r="11.5" />
      </g>
      <EmptyArtIcon icon={UserRound} cx={21.5} cy={44} size={13} />
      <EmptyArtIcon icon={UserRound} cx={170.5} cy={44} size={13} />
      <rect className="fill-primary" x="57" y="12" width="78" height="17" rx="8.5" />
      <EmptyArtIcon icon={Globe} cx={67} cy={20.5} size={11} className="text-primary-foreground" />
      <path
        className="stroke-primary-foreground/50"
        strokeWidth="3"
        strokeLinecap="round"
        d="M77.5 20.5H119"
      />
      {ROWS.map(({ icon, y, line }) => (
        <g key={y}>
          <EmptyArtIcon icon={icon} cx={67} cy={y} size={11} />
          <path
            className="stroke-muted-foreground/40"
            strokeWidth="3"
            strokeLinecap="round"
            d={`M79.5 ${y}h${line}`}
          />
        </g>
      ))}
    </>
  );
}
