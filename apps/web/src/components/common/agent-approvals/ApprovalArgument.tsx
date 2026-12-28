'use client';

import { useTranslations } from 'next-intl';
import RequestFacts from '@/components/common/requests/RequestFacts';
import { usePriorityLabel } from '@/hooks/usePriorityLabel';
import { argumentLabel, isBlank } from '@/utils/agentApproval';
import { formatDate, formatDateTime } from '@/utils/dates';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const MOMENT = /^\d{4}-\d{2}-\d{2}T[\d:.]+(Z|[+-]\d{2}:?\d{2})$/;

// One argument of an action, as a person reads it. `name` is the name of what an id points at.
export default function ApprovalArgument({
  argument,
  value,
  name,
}: {
  argument: string;
  value: unknown;
  name?: string;
}) {
  const t = useTranslations('issue.customFields');
  const tCard = useTranslations('approvals.card');
  const priorityLabel = usePriorityLabel();

  if (isBlank(value)) return <span className="text-muted-foreground">{tCard('empty')}</span>;
  if (name) return name;
  const plain = (one: unknown): string => {
    if (typeof one === 'boolean') return t(one ? 'yes' : 'no');
    const text = String(one);
    if (DATE.test(text)) return formatDate(text);
    if (MOMENT.test(text)) return formatDateTime(text);
    return argument === 'priority' ? priorityLabel(text) : text;
  };
  const values = [value].flat().filter((one) => !isBlank(one));
  if (values.every((one) => typeof one !== 'object')) {
    return <span className="whitespace-pre-wrap">{values.map(plain).join(', ')}</span>;
  }
  return (
    <span className="flex flex-col gap-2">
      {values.map((one, at) =>
        typeof one === 'object' ? (
          <RequestFacts
            key={at}
            rows={Object.entries(one as Record<string, unknown>).map(([key, inner]) => ({
              label: argumentLabel(key),
              value: <ApprovalArgument argument={key} value={inner} />,
            }))}
          />
        ) : (
          <span key={at}>{plain(one)}</span>
        ),
      )}
    </span>
  );
}
