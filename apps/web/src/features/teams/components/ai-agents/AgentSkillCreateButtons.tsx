import { Plus } from 'lucide-react';
import type { SkillLibrary } from '@/lib/api/endpoints/agentSkills';
import { Button } from '@/components/ui/button';

export function AgentSkillCreateButtons({
  targets,
  className,
  onChoose,
}: {
  targets: { label: string; library: SkillLibrary }[];
  className: string;
  onChoose: (library: SkillLibrary) => void;
}) {
  return targets.map(({ label, library }) => (
    <Button
      key={label}
      type="button"
      size="sm"
      variant="ghost"
      className={className}
      onClick={() => onChoose(library)}
    >
      <Plus className="size-3.5" />
      {label}
    </Button>
  ));
}
