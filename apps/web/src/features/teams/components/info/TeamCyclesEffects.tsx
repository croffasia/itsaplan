import { useTranslations } from 'next-intl';
import type { CycleModeChange } from '@/lib/api/endpoints/cycles';

// What a switch of the team's cycle mode does to the cycles it leaves and their issues,
// one line per effect that applies.
export default function TeamCyclesEffects({
  change,
  turningOn,
}: {
  change: CycleModeChange;
  turningOn: boolean;
}) {
  const t = useTranslations('teams.cycles');
  const mode = turningOn ? 'switchOn' : 'switchOff';
  const lines = [
    change.finishing > 0 && t(`${mode}.finishing`, { count: change.finishing }),
    change.moving > 0 && t(`${mode}.moving`, { count: change.moving }),
    change.deleting > 0 && t(`${mode}.deleting`, { count: change.deleting }),
    t('pastKept'),
  ].filter((line) => line !== false);

  return (
    <ul className="list-disc space-y-1 ps-5 text-sm text-muted-foreground">
      {lines.map((line) => (
        <li key={line}>{line}</li>
      ))}
    </ul>
  );
}
