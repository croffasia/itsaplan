'use client';

import { ArrowDownUp } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { DocumentCommentsSort as Sort } from '@/lib/api/endpoints/userPreferences';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useAccountPreferences, useUpdateAccountPreferences } from '@/services/preferences.service';

const LABELS = { position: 'sortPosition', created: 'sortCreated' } as const;

// The order of the threads in the comments panel. It is an account preference, so it holds
// on every page.
export default function DocumentCommentsSort() {
  const t = useTranslations('documents.comments');
  const sort = useAccountPreferences().documentCommentsSort;
  const { mutate } = useUpdateAccountPreferences();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="text-muted-foreground"
          aria-label={t('sort')}
          title={t('sort')}
        >
          <ArrowDownUp />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {(Object.keys(LABELS) as Sort[]).map((value) => (
          <DropdownMenuCheckboxItem
            key={value}
            checked={sort === value}
            onCheckedChange={() => mutate({ documentCommentsSort: value })}
          >
            {t(LABELS[value])}
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
