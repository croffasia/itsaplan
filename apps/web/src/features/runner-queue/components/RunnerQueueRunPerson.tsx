import type { RunnerQueuePerson } from '@/lib/api/endpoints/runnerQueue';
import Avatar from '@/components/common/Avatar';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

export default function RunnerQueueRunPerson({
  name,
  image,
  agentUsername,
}: RunnerQueuePerson & { agentUsername?: string | null }) {
  const person = (
    <span className="flex min-w-0 items-center gap-1.5">
      <Avatar name={name} image={image} />
      <span dir="auto" className="min-w-0">
        {name}
      </span>
    </span>
  );
  if (!agentUsername) return person;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{person}</TooltipTrigger>
      <TooltipContent dir="ltr">@{agentUsername}</TooltipContent>
    </Tooltip>
  );
}
