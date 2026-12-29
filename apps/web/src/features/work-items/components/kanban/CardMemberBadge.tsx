import type { BoardIssue } from '@/lib/api/endpoints/issues';
import type { Assignee } from '@/lib/api/endpoints/projects';
import type { Maps } from '@/utils/project';
import { customFieldId, isCustomFieldKey, type PropertyKey } from '@/utils/viewSettings';
import Avatar from '@/components/common/Avatar';
import { FACT } from '@/components/common/IssueBadges';
import { Badge } from '@/components/ui/badge';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

export function cardMembers(issue: BoardIssue, maps: Maps, properties: PropertyKey[]) {
  const keys = properties.filter(isCustomFieldKey);
  if (!keys.length) return [];
  return [...new Set(keys.map(customFieldId))].flatMap((id) => {
    const field = maps.memberFieldById.get(id);
    if (!field || (field.issueTypeId != null && field.issueTypeId !== issue.typeId)) return [];
    const entry = issue.fieldValues.find((v) => v.fieldId === field.id);
    if (!entry) return [];
    let ids = entry.userIds ?? [];
    if (field.fieldType === 'member') ids = typeof entry.value === 'string' ? [entry.value] : [];
    const people = ids.flatMap((id) => maps.assigneeById.get(id) ?? []);
    return people.length ? [{ field, people }] : [];
  });
}

const MAX_AVATARS = 3;

export function CardMemberBadge({ name, people }: { name: string; people: Assignee[] }) {
  const label = name + ': ' + people.map((person) => person.name).join(', ');
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Badge variant="outline" className={cn(FACT, 'max-w-full')}>
          <span className="sr-only" dir="auto">
            {label}
          </span>
          <span aria-hidden className="truncate" dir="auto">
            {name}
          </span>
          <span aria-hidden className="flex shrink-0 items-center -space-x-1 rtl:space-x-reverse">
            {people.slice(0, MAX_AVATARS).map((person) => (
              <Avatar
                key={person.userId}
                name={person.name}
                image={person.image}
                className="size-4 text-[8px] ring-1 ring-[var(--kanban-card)]"
              />
            ))}
          </span>
          {people.length > MAX_AVATARS && (
            <span aria-hidden dir="ltr">
              +{people.length - MAX_AVATARS}
            </span>
          )}
        </Badge>
      </TooltipTrigger>
      <TooltipContent className="max-w-xs break-words">
        <span dir="auto">{label}</span>
      </TooltipContent>
    </Tooltip>
  );
}
