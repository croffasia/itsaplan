import { useTranslations } from 'next-intl';
import DialogPlaceButton, { PLACE_LIST_CLASS } from '@/components/common/overlay/DialogPlaceButton';
import DialogPlaceName from '@/components/common/overlay/DialogPlaceName';
import TeamMark from '@/components/common/TeamMark';
import PopoverPick, { type PickGroup, type PickItem } from '@/components/common/fields/PopoverPick';
import { projectPlace } from '@/utils/dialogPlace';
import type { CyclePlace } from '../../utils/cyclePlaces';

const same = (a: CyclePlace, b: CyclePlace) => a.kind === b.kind && a.id === b.id;

// Where a new cycle under Home is created, in the dialog's header: a menu of `places` by team, or
// only the name when there is one. A team that runs team cycles is picked itself, the others open
// to their projects.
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
  const name =
    value.kind === 'team' ? (
      <DialogPlaceName team={value} />
    ) : (
      <DialogPlaceName {...projectPlace(value)} />
    );
  if (places.length < 2) return name;

  const pick = (place: CyclePlace) => ({
    key: `${place.kind}:${place.id}`,
    label: place.name,
    selected: same(place, value),
    onSelect: () => onChange(place),
  });
  const teams = new Map<number, PickGroup>();
  const rows: { name: string; row: PickGroup | PickItem }[] = [];
  for (const place of places) {
    if (place.kind === 'team') {
      rows.push({
        name: place.name,
        row: {
          ...pick(place),
          search: place.name,
          icon: <TeamMark name={place.name} image={place.image} small />,
          trailing: (
            <span className="text-xs font-normal text-muted-foreground">
              {t('place.wholeTeam')}
            </span>
          ),
        },
      });
      continue;
    }
    let team = teams.get(place.teamId);
    if (!team) {
      team = {
        heading: place.teamName,
        icon: <TeamMark name={place.teamName} image={place.teamImage} small />,
        items: [],
      };
      teams.set(place.teamId, team);
      rows.push({ name: place.teamName, row: team });
    }
    team.items.push({
      ...pick(place),
      search: `${place.name} ${place.key} ${place.teamName}`,
      icon: null,
    });
  }
  rows.sort((a, b) => a.name.localeCompare(b.name));

  return (
    <PopoverPick
      collapsible
      trigger={<DialogPlaceButton label={t('place.label')}>{name}</DialogPlaceButton>}
      inputPlaceholder={t('place.find')}
      emptyText={t('place.empty')}
      contentClassName={PLACE_LIST_CLASS}
      groups={rows.map(({ row }) => row)}
    />
  );
}
