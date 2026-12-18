import { Search, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Input } from '@/components/ui/input';

// The search over the add panel's list. Down arrow moves on to the widgets (AddWidgetPanel).
export default function AddWidgetPanelSearch({
  query,
  onQueryChange,
}: {
  query: string;
  onQueryChange: (query: string) => void;
}) {
  const t = useTranslations('dashboards');
  return (
    <div className="relative mx-5 mb-3">
      <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        autoFocus
        data-panel-stop
        aria-label={t('searchWidgets')}
        value={query}
        onChange={(e) => onQueryChange(e.target.value)}
        placeholder={t('searchWidgets')}
        className="ps-9 pe-9"
      />
      {query && (
        <button
          type="button"
          onClick={() => onQueryChange('')}
          className="absolute end-3 top-1/2 -translate-y-1/2 rounded-sm text-muted-foreground transition-colors hover:text-foreground"
          aria-label={t('clearSearch')}
        >
          <X className="size-4" />
        </button>
      )}
    </div>
  );
}
