import { AgentRunnerCodeBlock } from './AgentRunnerCodeBlock';

// One snippet of the runner walkthrough under its file name and where that file goes.
export function AgentRunnerHelpFile({
  name,
  place,
  code,
}: {
  name: string;
  place: string;
  code: string;
}) {
  return (
    <div className="space-y-1.5">
      <p className="flex flex-wrap items-baseline gap-x-2 text-xs text-muted-foreground">
        <span dir="ltr" className="font-mono text-foreground">
          {name}
        </span>
        {place}
      </p>
      <AgentRunnerCodeBlock code={code} />
    </div>
  );
}
