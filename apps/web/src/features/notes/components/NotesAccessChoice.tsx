import { useTranslations } from 'next-intl';
import { ACCESS_ICON } from '@/components/common/access/accessVisibility';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import type { NewBoardVisibility } from '../utils/visibility';

const CHOICES: NewBoardVisibility[] = ['public', 'private'];

// Who sees a new board, with a line on what the choice means.
export default function NotesAccessChoice({
  value,
  projectName,
  onChange,
}: {
  value: NewBoardVisibility;
  // The project whose members see a public board.
  projectName: string;
  onChange: (value: NewBoardVisibility) => void;
}) {
  const t = useTranslations('notes');

  return (
    <div className="flex flex-col gap-2">
      <span id="board-access" className="text-sm leading-none font-medium">
        {t('columns.access')}
      </span>
      <Tabs value={value} onValueChange={(next) => onChange(next as NewBoardVisibility)}>
        <TabsList
          aria-labelledby="board-access"
          className="grid h-9 w-full grid-cols-2 bg-foreground/[0.04] p-0.5"
        >
          {CHOICES.map((choice) => {
            const Icon = ACCESS_ICON[choice];
            return (
              <TabsTrigger
                key={choice}
                value={choice}
                className="gap-2 font-normal text-muted-foreground data-[state=active]:font-medium dark:data-[state=active]:bg-secondary"
              >
                <Icon className="size-4" />
                {t(`visibility.${choice}`)}
              </TabsTrigger>
            );
          })}
        </TabsList>
      </Tabs>
      <p className="text-sm text-muted-foreground">
        {value === 'private' ? t('privateHint') : t('publicHint', { project: projectName })}
      </p>
    </div>
  );
}
