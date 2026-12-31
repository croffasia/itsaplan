import { ChevronDown, Globe, Lock } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';

const OPTIONS = [
  { key: 'everyone', internal: false, Icon: Globe },
  { key: 'internal', internal: true, Icon: Lock },
] as const;

export default function CommentVisibilityMenu({
  internal,
  onChange,
  onOpenChange,
  onClosed,
}: {
  internal: boolean;
  onChange: (internal: boolean) => void;
  onOpenChange?: (open: boolean) => void;
  // Takes the focus once the menu is closed.
  onClosed: () => void;
}) {
  const t = useTranslations('issue.comments.visibility');
  const chosen = OPTIONS.find((option) => option.internal === internal)!;

  return (
    <DropdownMenu onOpenChange={onOpenChange}>
      <DropdownMenuTrigger asChild>
        <Button
          size="sm"
          variant="ghost"
          title={t('label')}
          className={cn(
            'gap-1.5 px-2 text-[13px]',
            !internal && 'text-muted-foreground hover:text-foreground',
          )}
        >
          <chosen.Icon className={cn('size-3.5', internal && 'text-warning')} />
          {t(chosen.key)}
          <ChevronDown className="size-3.5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        className="w-72"
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          onClosed();
        }}
      >
        {OPTIONS.map(({ key, internal: value, Icon }) => (
          <DropdownMenuCheckboxItem
            key={key}
            checked={value === internal}
            onCheckedChange={() => onChange(value)}
            className="items-start gap-2.5"
          >
            <Icon className={cn('mt-0.5 size-4', value && 'text-warning')} />
            <span className="min-w-0">
              <span className="block font-medium">{t(key)}</span>
              <span className="block text-xs text-muted-foreground">{t(`${key}Hint`)}</span>
            </span>
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
