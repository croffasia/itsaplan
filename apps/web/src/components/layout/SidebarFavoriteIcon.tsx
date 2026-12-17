import { FileText, Navigation2, Star } from 'lucide-react';
import { useFavoriteKinds } from '@/cloud';
import type { FavoriteTarget } from '@/lib/api/endpoints/favorites';
import { viewIcon } from '@/utils/viewIcons';
import StateIcon from '@/components/common/StateIcon';

// The icon of a favorite: an issue's state, a board's or a view's icon, a page's emoji, the icon
// of an extension's kind.
export default function SidebarFavoriteIcon({ target }: { target: FavoriteTarget }) {
  const kinds = useFavoriteKinds();
  const className = 'size-4 shrink-0 text-muted-foreground';
  switch (target.kind) {
    case 'issue':
      return <StateIcon stateType={target.stateType} color={target.color} />;
    case 'initiative':
      return <Navigation2 className={className} />;
    case 'document':
      return target.icon ? (
        <span className="grid size-4 shrink-0 place-items-center text-sm leading-none" aria-hidden>
          {target.icon}
        </span>
      ) : (
        <FileText className={className} />
      );
    case 'board':
    case 'view': {
      const Icon = viewIcon(target.icon);
      return <Icon className={className} />;
    }
    case 'extension': {
      const Icon = kinds[target.extensionKind]?.Icon ?? Star;
      return <Icon className={className} />;
    }
  }
}
