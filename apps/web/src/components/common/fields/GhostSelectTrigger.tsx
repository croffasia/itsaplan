import type { ComponentProps } from 'react';
import { SelectTrigger } from '@/components/ui/select';
import { cn } from '@/lib/utils';

export default function GhostSelectTrigger({
  className,
  ...props
}: ComponentProps<typeof SelectTrigger>) {
  return (
    <SelectTrigger
      className={cn(
        'gap-1 border-0 bg-transparent px-2 shadow-none hover:bg-accent data-[state=open]:bg-accent dark:bg-transparent dark:hover:bg-accent dark:data-[state=open]:bg-accent',
        className,
      )}
      {...props}
    />
  );
}
