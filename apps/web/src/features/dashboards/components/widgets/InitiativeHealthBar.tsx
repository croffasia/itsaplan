import { useTranslations } from 'next-intl';
import type { InitiativeGroup, InitiativeHealth } from '@/lib/api/endpoints/initiatives';
import { healthColor } from '@/utils/initiativeMeta';

// The open initiatives by health in one bar, the counts beside their colors under it.
export default function InitiativeHealthBar({ groups }: { groups: InitiativeGroup[] }) {
  const t = useTranslations('initiatives.health');
  const total = groups.reduce((sum, group) => sum + group.total, 0);
  const shown = groups.filter((group) => group.total > 0);
  const health = (key: string) => (key === 'none' ? null : (key as InitiativeHealth));
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex h-2 gap-0.5 overflow-hidden rounded-full">
        {shown.map((group) => (
          <span
            key={group.key}
            style={{
              width: `${(group.total / total) * 100}%`,
              backgroundColor: healthColor(health(group.key)),
            }}
          />
        ))}
      </div>
      <div className="flex flex-wrap gap-x-3 text-xs text-muted-foreground">
        {shown.map((group) => (
          <span key={group.key} className="flex items-center gap-1.5">
            <span
              className="size-2 rounded-full"
              style={{ backgroundColor: healthColor(health(group.key)) }}
            />
            {t(health(group.key) ?? 'unknown')}
            <span className="font-medium text-foreground tabular-nums">{group.total}</span>
          </span>
        ))}
      </div>
    </div>
  );
}
