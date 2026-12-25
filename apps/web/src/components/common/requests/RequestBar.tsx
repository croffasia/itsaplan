'use client';

import { ArrowLeft, ChevronDown, ChevronUp } from 'lucide-react';
import { Button } from '@/components/ui/button';

export default function RequestBar({
  title,
  labels,
  onBack,
  onStep,
}: {
  title: string;
  labels: { back: string; previous: string; next: string };
  onBack: () => void;
  onStep: (by: 1 | -1) => void;
}) {
  return (
    <div className="flex h-12 shrink-0 items-center gap-1 border-b px-3">
      <Button variant="ghost" size="sm" className="md:hidden" onClick={onBack}>
        <ArrowLeft className="rtl:rotate-180" />
        {labels.back}
      </Button>
      <span className="min-w-0 flex-1 truncate px-1 text-sm text-muted-foreground tabular-nums">
        {title}
      </span>
      <Button
        variant="ghost"
        size="icon"
        className="size-8"
        title={`${labels.previous} (K)`}
        aria-label={labels.previous}
        onClick={() => onStep(-1)}
      >
        <ChevronUp />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        className="size-8"
        title={`${labels.next} (J)`}
        aria-label={labels.next}
        onClick={() => onStep(1)}
      >
        <ChevronDown />
      </Button>
    </div>
  );
}
