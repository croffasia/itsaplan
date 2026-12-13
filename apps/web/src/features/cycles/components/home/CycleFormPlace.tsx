import { ChevronDown } from 'lucide-react';
import { useTranslations } from 'next-intl';
import TeamMark from '@/components/common/TeamMark';
import PopoverPick from '@/components/common/fields/PopoverPick';
import type { CyclePlace } from '../../utils/cyclePlaces';

const same = (a: CyclePlace, b: CyclePlace) => a.kind === b.kind && a.id === b.id;

// A team's initials, or a project's key as a tile of the same size, as the Home filter marks a
// stack of them, so the names line up.
function mark(place: CyclePlace) {
  if (place.kind === 'team') return <TeamMark name={place.name} small />;
  return (
    <span
      aria-hidden
      dir="ltr"
      className="flex size-4 shrink-0 items-center justify-center rounded-[4px] bg-muted font-mono text-[7px] font-medium text-foreground uppercase"
    >
      {place.key.slice(0, 2)}
    </span>
  );
}

// Where a new cycle under Home is created, in the dialog's title, as the initiative dialog
// names its lead team: a menu of `places`, teams and projects apart, or only the name when
// there is one.
export default function CycleFormPlace({
  value,
  places,
  onChange,
}: {
  value: CyclePlace;
  places: CyclePlace[];
  onChange: (place: CyclePlace) => void;
}) {
  const t = useTranslations('cycles');
  const name = (
    <>
      {mark(value)}
      <span dir="auto" className="truncate">
        {value.name}
      </span>
    </>
  );
  if (places.length < 2) return <span className="flex items-center gap-1.5">{name}</span>;

  const items = (kind: CyclePlace['kind']) =>
    places
      .filter((place) => place.kind === kind)
      .map((place) => ({
        key: `${place.kind}:${place.id}`,
        search: place.kind === 'team' ? place.name : `${place.teamName} ${place.name} ${place.key}`,
        icon: mark(place),
        label: place.name,
        trailing: place.kind === 'project' && (
          <span dir="auto" className="max-w-40 truncate text-xs text-muted-foreground">
            {place.teamName}
          </span>
        ),
        selected: same(place, value),
        onSelect: () => onChange(place),
      }));

  return (
    <PopoverPick
      trigger={
        <button
          type="button"
          aria-label={t('place.label')}
          className="flex max-w-56 items-center gap-1.5 outline-none focus-visible:underline"
        >
          {name}
          <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
        </button>
      }
      inputPlaceholder={t('place.find')}
      emptyText={t('place.empty')}
      contentClassName="w-96"
      groups={[
        { heading: t('place.teams'), items: items('team') },
        { heading: t('place.projects'), items: items('project') },
      ]}
    />
  );
}
