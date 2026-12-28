import type { ReactNode } from 'react';
import TeamMark from '@/components/common/TeamMark';

// A team named in the subtitle of a Docs home.
export default function DocumentsTeamLabel({
  name,
  image,
  children,
}: {
  name: string;
  image: string | null;
  children?: ReactNode;
}) {
  return (
    <span className="inline-flex max-w-full items-center gap-1.5 align-bottom font-medium text-foreground">
      <TeamMark name={name} image={image} small />
      <span dir="auto" className="truncate">
        {children ?? name}
      </span>
    </span>
  );
}
