import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { ReleaseIssue } from '@/lib/api/endpoints/releases';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import LoadFailed from '@/components/common/page/LoadFailed';
import SearchInput from '@/components/common/SearchInput';
import { useReleaseCandidates } from '../services/releases.service';

export default function ReleaseIssuePicker({
  teamId,
  included,
  onPick,
}: {
  teamId: number;
  included: ReleaseIssue[];
  onPick: (issue: ReleaseIssue) => void;
}) {
  const t = useTranslations('releases');
  const c = useTranslations('common');
  const [search, setSearch] = useState('');
  const term = useDebouncedValue(search.trim(), 250);
  const query = useReleaseCandidates(teamId, term);
  const loading = query.isPending || term !== search.trim();
  const existing = new Set(included.map((issue) => issue.id));
  const available = query.data?.filter((issue) => !existing.has(issue.id)) ?? [];

  return (
    <div className="flex flex-col gap-2 text-sm">
      <SearchInput
        value={search}
        onChange={(value) => setSearch(value.slice(0, 200))}
        placeholder={t('search')}
      />
      {loading && <p role="status">{c('loading')}</p>}
      {!loading && query.isError && <LoadFailed onRetry={() => void query.refetch()} />}
      {!loading && query.isSuccess && !available.length && <p role="status">{c('nothingFound')}</p>}
      {!loading && query.isSuccess && available.length > 0 && (
        <ul className="max-h-60 overflow-y-auto">
          {available.map((issue) => (
            <li key={issue.id}>
              <button
                type="button"
                className="flex w-full items-center gap-3 rounded-md px-2 py-2 text-start hover:bg-accent focus-visible:bg-accent"
                onClick={() => onPick(issue)}
              >
                <span dir="ltr" className="shrink-0 font-mono text-xs text-subtle-foreground">
                  {issue.identifier}
                </span>
                <bdi className="min-w-0 truncate">{issue.title}</bdi>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
