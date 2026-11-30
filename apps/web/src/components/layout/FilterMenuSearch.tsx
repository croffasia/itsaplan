import type { ComponentProps } from 'react';
import { CommandInput } from '@/components/ui/command';
import FilterMenuBackButton from '@/components/layout/FilterMenuBackButton';

// The search field of a step of the filter menu, after a back button when the step was
// opened from the fields.
export default function FilterMenuSearch({
  onBack,
  ...props
}: ComponentProps<typeof CommandInput> & { onBack?: () => void }) {
  if (!onBack) return <CommandInput {...props} />;
  return (
    <div className="flex items-center border-b ps-1.5 [&>[data-slot=command-input-wrapper]]:min-w-0 [&>[data-slot=command-input-wrapper]]:flex-1 [&>[data-slot=command-input-wrapper]]:border-0 [&>[data-slot=command-input-wrapper]]:ps-1.5">
      <FilterMenuBackButton onBack={onBack} />
      <CommandInput {...props} />
    </div>
  );
}
