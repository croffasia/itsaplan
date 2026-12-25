import { Blocks, Globe } from 'lucide-react';
import { IntegrationIcon } from '@/components/common/IntegrationIcon';
import { cn } from '@/lib/utils';
import { APP_GROUP, type ApprovalGroup } from '../../utils/approvalActions';

export default function ApprovalActionIcon({
  group,
  className = 'size-9',
}: {
  group: ApprovalGroup;
  className?: string;
}) {
  if (group.integration)
    return <IntegrationIcon integration={group.integration} className={className} />;
  const Icon = group.key === APP_GROUP ? Blocks : Globe;
  return (
    <span
      className={cn(
        'flex shrink-0 items-center justify-center rounded-lg bg-muted text-foreground',
        className,
      )}
    >
      <Icon className="size-[50%]" />
    </span>
  );
}
