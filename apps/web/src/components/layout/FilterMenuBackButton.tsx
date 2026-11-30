import { ChevronLeft } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';

// Returns a step of the filter menu to the fields.
export default function FilterMenuBackButton({ onBack }: { onBack: () => void }) {
  const t = useTranslations('common');
  return (
    <Button
      variant="ghost"
      size="icon"
      className="size-6 shrink-0 text-muted-foreground"
      onClick={onBack}
      aria-label={t('back')}
      title={t('back')}
    >
      <ChevronLeft className="rtl:rotate-180" />
    </Button>
  );
}
