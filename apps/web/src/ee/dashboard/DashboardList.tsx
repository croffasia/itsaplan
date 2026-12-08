import { useTranslations } from 'next-intl';

export default function DashboardList({
  rows,
}: {
  rows: { key: string | number; title: string; detail: string; value: string }[];
}) {
  const t = useTranslations('zuna.dashboard');
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">{t('empty')}</p>;
  return (
    <ul>
      {rows.map((row) => (
        <li
          key={row.key}
          className="flex items-center justify-between gap-4 border-b border-border/60 py-2.5"
        >
          <div className="min-w-0 flex-1">
            <p dir="auto" className="truncate text-sm">
              {row.title}
            </p>
            <p dir="auto" className="truncate text-xs text-muted-foreground">
              {row.detail}
            </p>
          </div>
          <span className="shrink-0 text-sm tabular-nums">{row.value}</span>
        </li>
      ))}
    </ul>
  );
}
