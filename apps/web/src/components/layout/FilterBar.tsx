import { useState, type ReactElement } from 'react';
import { Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { CustomField } from '@/lib/api/endpoints/customFields';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import {
  EMPTY_FILTER_SET,
  withLoneMatchCleared,
  type FilterCondition,
  type FilterSet,
} from '@/utils/filters';
import { isRollingDueOperator } from '@/utils/filterFields';
import { useFilterFields } from '@/hooks/useFilterFields';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import FilterCommandMenu from '@/components/layout/FilterCommandMenu';
import FilterConditionPill from '@/components/layout/FilterConditionPill';

// The row of filter condition pills, an add-condition button and a button that
// clears every condition. With two or more conditions it leads with whether an issue
// must match all of them or any one. Filters apply to whichever layout is active;
// empty/half-built conditions are ignored. A form's field gives its own `addButton` and
// keeps the clear button for what the pills cannot remove one by one. The add menu does not
// offer the fields `omit` names; a condition already on one keeps its pill, to be removed.
export default function FilterBar({
  filters,
  onChange,
  project,
  customFields,
  addButton,
  omit,
}: {
  filters: FilterSet;
  onChange: (filters: FilterSet) => void;
  project: ProjectDetail;
  customFields: CustomField[];
  addButton?: ReactElement;
  omit?: readonly string[];
}) {
  const t = useTranslations('filters');
  const tCommon = useTranslations('common');
  const { fieldSpecs } = useFilterFields(project.project.ref, filters);
  const [addOpen, setAddOpen] = useState(false);
  // The pills read a catalog that also carries the fields only the current
  // conditions still name, so a condition on a switched-off section stays visible
  // and removable while the add menu no longer offers it.
  const specByField = new Map(fieldSpecs(project, customFields, filters).map((s) => [s.field, s]));

  const update = (id: string, patch: Partial<FilterCondition>) =>
    onChange({
      ...filters,
      conditions: filters.conditions.map((c) => (c.id === id ? { ...c, ...patch } : c)),
    });

  const remove = (id: string) =>
    onChange(
      withLoneMatchCleared({
        ...filters,
        conditions: filters.conditions.filter((c) => c.id !== id),
      }),
    );

  // Also for a single condition: one on a deleted field has no pill to remove it from.
  const clearable = addButton
    ? filters.conditions.length > 1 || filters.conditions.some((c) => !specByField.has(c.field))
    : filters.conditions.length > 0;

  const setMatch = (match: string) => {
    const { match: _match, ...all } = filters;
    onChange(match === 'any' ? { ...filters, match: 'any' } : all);
  };

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {filters.conditions.length > 1 && (
        <Select value={filters.match ?? 'all'} onValueChange={setMatch}>
          <SelectTrigger
            size="sm"
            aria-label={t('match.label')}
            className="gap-1 border-0 bg-muted px-2 text-sm shadow-none data-[size=sm]:h-7 dark:bg-muted"
          >
            <SelectValue>{t(filters.match === 'any' ? 'match.any' : 'match.all')}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t('match.all')}</SelectItem>
            <SelectItem value="any">{t('match.any')}</SelectItem>
          </SelectContent>
        </Select>
      )}
      {filters.conditions.map((cond) => {
        const spec = specByField.get(cond.field);
        if (!spec) return null; // a field that no longer exists (deleted custom field / column)
        return (
          <FilterConditionPill
            key={cond.id}
            spec={spec}
            cond={Array.isArray(cond.values) ? cond : { ...cond, values: [] }}
            project={project}
            onOperatorChange={(op) =>
              update(cond.id, isRollingDueOperator(op) ? { op, values: [] } : { op })
            }
            onValuesChange={(values) => update(cond.id, { values })}
            onRemove={() => remove(cond.id)}
          />
        );
      })}

      <Popover open={addOpen} onOpenChange={setAddOpen}>
        <PopoverTrigger asChild>
          {addButton ?? (
            <Button variant="ghost" size="icon" className="size-6" title={t('add')}>
              <Plus className="size-3.5" />
            </Button>
          )}
        </PopoverTrigger>
        <PopoverContent align="start" className="w-72 p-0">
          <FilterCommandMenu
            filters={filters}
            onChange={onChange}
            project={project}
            customFields={customFields}
            onClose={() => setAddOpen(false)}
            omit={omit}
          />
        </PopoverContent>
      </Popover>

      {clearable && (
        <Button
          variant="ghost"
          size="sm"
          className={`h-6 px-2 text-xs text-muted-foreground ${addButton ? '' : 'ms-auto'}`}
          onClick={() => onChange(EMPTY_FILTER_SET)}
        >
          {tCommon('clearFilters')}
        </Button>
      )}
    </div>
  );
}
