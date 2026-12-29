import { Trash } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { SkillCopy } from '@/lib/api/endpoints/agentSkills';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

// The delete button of a skill with copies: it asks which of them to delete.
export function SkillDeleteMenu({
  name,
  copies,
  onDelete,
}: {
  name: string;
  copies: SkillCopy[];
  onDelete: (copy: SkillCopy) => void;
}) {
  const t = useTranslations('teams.skills');
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="size-8 text-muted-foreground hover:text-destructive"
          aria-label={t('deleteLabel', { name })}
        >
          <Trash className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-w-72">
        {copies.map((copy) => (
          <DropdownMenuItem
            key={copy.id}
            className="min-h-11 wrap-anywhere sm:min-h-8"
            variant="destructive"
            onSelect={() => onDelete(copy)}
          >
            <span className="flex min-w-0 flex-col">
              {copy.teamName === null
                ? t('deleteInWorkspace')
                : t('deleteInTeam', { team: copy.teamName })}
              {copy.name !== name && (
                <span className="text-xs text-muted-foreground">{copy.name}</span>
              )}
            </span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
