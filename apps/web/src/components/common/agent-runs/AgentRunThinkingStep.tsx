import { Brain } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import type { TracePart } from './externalTraceParts';
import { STEP_ROW, UNDER_NAME } from './agentRunStepRow';
import AgentRunStepTime from './AgentRunStepTime';

// What the model reasoned before it answered. The run's answer is the text it wrote, so
// this is a step of its own, folded away until a reader wants it.
export default function AgentRunThinkingStep({
  part,
  start,
}: {
  part: Extract<TracePart, { type: 'thinking' }>;
  start: number;
}) {
  const t = useTranslations('issue.agentRuns');
  return (
    <Collapsible>
      <CollapsibleTrigger
        className={cn(
          STEP_ROW,
          'outline-none hover:bg-accent/50 focus-visible:ring-[3px] focus-visible:ring-ring/50',
        )}
      >
        <AgentRunStepTime at={part.receivedAt} start={start} />
        <Brain aria-hidden className="size-4 text-muted-foreground" />
        <span className="truncate text-sm text-muted-foreground">{t('thinking')}</span>
      </CollapsibleTrigger>
      <CollapsibleContent className={cn(UNDER_NAME, 'pt-1 pb-3')}>
        <p
          dir="auto"
          className="max-h-80 overflow-y-auto text-xs whitespace-pre-wrap text-muted-foreground"
        >
          {part.text}
        </p>
      </CollapsibleContent>
    </Collapsible>
  );
}
