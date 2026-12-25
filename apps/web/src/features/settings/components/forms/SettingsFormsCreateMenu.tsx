'use client';

import { Bot, FileText } from 'lucide-react';
import { useTranslations } from 'next-intl';
import PageCreateButton from '@/components/common/page/PageCreateButton';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

const TYPES = [
  { type: 'form', Icon: FileText },
  { type: 'agents', Icon: Bot },
] as const;

export type ChannelType = (typeof TYPES)[number]['type'];

// The plus of the channels page: what the new channel takes requests from.
export default function SettingsFormsCreateMenu({
  onCreate,
}: {
  onCreate: (type: ChannelType) => void;
}) {
  const t = useTranslations('sections.channels');
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <PageCreateButton label={t('new')} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80">
        {TYPES.map(({ type, Icon }) => (
          <DropdownMenuItem
            key={type}
            className="items-start gap-3 px-2.5 py-2.5"
            onSelect={() => onCreate(type)}
          >
            <Icon className="mt-0.5 size-4" />
            <span className="min-w-0">
              <span className="block text-sm font-medium">{t(`types.${type}`)}</span>
              <span className="block text-xs text-muted-foreground">{t(`typeHints.${type}`)}</span>
            </span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
