import type { ReactNode, Ref } from 'react';
import { ImagePlus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import DocumentIconPicker from './DocumentIconPicker';

const TITLE =
  'min-w-0 flex-1 text-[clamp(30px,4cqi,40px)] leading-[1.12] font-semibold tracking-[-0.035em] text-balance';

// `canEdit` picks the editing controls; `editable` is false while the editing session is
// not ready yet. Without `onIconChange` the title has no icon. "Add icon" and "Add cover"
// show above the title while the pointer is over it.
export default function DocumentPageTitle({
  ref,
  title,
  icon,
  canEdit,
  editable,
  onChange,
  onSave,
  onSubmit,
  onIconChange,
  onAddCover,
  children,
}: {
  ref: Ref<HTMLTextAreaElement>;
  title: string;
  icon: string | null;
  canEdit: boolean;
  editable: boolean;
  onChange: (title: string) => void;
  onSave: () => void;
  onSubmit: () => void;
  onIconChange?: (icon: string | null) => void;
  onAddCover?: () => void;
  children: ReactNode;
}) {
  const t = useTranslations('documents');
  const addIcon = canEdit && onIconChange && !icon;

  return (
    <header className="group/title relative mb-8 flex flex-col gap-3">
      {(addIcon || onAddCover) && (
        <div className="absolute -start-2.5 -top-9 flex gap-0.5 opacity-0 transition-opacity group-hover/title:opacity-100 focus-within:opacity-100 has-aria-expanded:opacity-100">
          {addIcon && <DocumentIconPicker icon={null} editable onChange={onIconChange} />}
          {onAddCover && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-2.5 text-[13px] text-muted-foreground has-[>svg]:px-2.5"
              onClick={onAddCover}
            >
              <ImagePlus />
              {t('addCover')}
            </Button>
          )}
        </div>
      )}
      <div className="flex items-center gap-2.5">
        {onIconChange && icon && (
          <DocumentIconPicker icon={icon} editable={canEdit} onChange={onIconChange} />
        )}
        {canEdit ? (
          <textarea
            ref={ref}
            value={title}
            readOnly={!editable}
            rows={1}
            maxLength={255}
            placeholder={t('titlePlaceholder')}
            aria-label={t('pageTitle')}
            dir="auto"
            spellCheck={false}
            className={cn(
              TITLE,
              '[field-sizing:content] resize-none overflow-hidden bg-transparent outline-none placeholder:text-muted-foreground/60',
            )}
            onChange={(event) => onChange(event.target.value.replace(/[\r\n]+/g, ''))}
            onBlur={onSave}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
              event.preventDefault();
              onSubmit();
            }}
          />
        ) : (
          <h1 className={TITLE} dir="auto">
            {title.trim() || t('untitled')}
          </h1>
        )}
      </div>
      {children}
    </header>
  );
}
