'use client';

import { useState, type ReactNode } from 'react';
import { Search } from 'lucide-react';
import { useTranslations } from 'next-intl';
import {
  useApprovalActionOptionsQuery,
  useSetApprovalActions,
} from '@/services/agentApprovals.service';
import Modal from '@/components/common/overlay/Modal';
import { EmptyState } from '@/components/common/page/EmptyState';
import LoadFailed from '@/components/common/page/LoadFailed';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import { Input } from '@/components/ui/input';
import { approvalEntries, approvalGroupOf, type ApprovalGroup } from '../../utils/approvalActions';
import { ToolAddFooter } from '../agent-tools/ToolAddFooter';
import { ToolRailEntry } from '../agent-tools/ToolRailEntry';
import ApprovalActionIcon from './ApprovalActionIcon';
import ApprovalAddPane from './ApprovalAddPane';

// Picks the actions a person approves first. A selection may span several groups.
export default function ApprovalAddDialog({
  teamId,
  teamName,
  groups,
  onClose,
}: {
  teamId: number;
  teamName: string;
  groups: ApprovalGroup[];
  onClose: () => void;
}) {
  const t = useTranslations('approvals.actions');
  const options = useApprovalActionOptionsQuery(teamId);
  const actions = options.data;
  const save = useSetApprovalActions(teamId);
  const [query, setQuery] = useState('');
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const all = approvalEntries(groups, actions ?? [], selected, query, (effect) =>
    t(`effect.${effect}`),
  );
  const entries = all.filter((entry) => entry.tools.length > 0);
  const active = entries.find((entry) => entry.integration.key === openKey) ?? entries[0];
  const groupOf = (key: string) => approvalGroupOf(groups, { group: key, groupLabel: null });

  let content: ReactNode;
  if (options.isLoadingError) {
    content = <LoadFailed onRetry={() => void options.refetch()} />;
  } else if (!actions) {
    content = <ListSkeleton rows={6} className="flex-1 p-4" />;
  } else if (!active) {
    content = <EmptyState title={t('nothingFound')} description={t('noMatches')} />;
  } else {
    content = (
      <>
        <nav className="max-h-40 shrink-0 space-y-0.5 overflow-y-auto border-b p-2 sm:max-h-none sm:w-64 sm:border-e sm:border-b-0">
          {entries.map((entry) => (
            <ToolRailEntry
              key={entry.integration.key}
              entry={entry}
              icon={
                <ApprovalActionIcon
                  group={groupOf(entry.integration.key)}
                  className="size-6 rounded-md text-[10px]"
                />
              }
              active={entry === active}
              star={false}
              onOpen={setOpenKey}
            />
          ))}
        </nav>
        <ApprovalAddPane
          key={active.integration.key}
          entry={active}
          group={groupOf(active.integration.key)}
          selected={selected}
          onToggle={(keys, on) =>
            setSelected((was) =>
              on ? [...new Set([...was, ...keys])] : was.filter((key) => !keys.includes(key)),
            )
          }
        />
      </>
    );
  }

  return (
    <Modal title={t('add')} scope={teamName} onClose={onClose} wide="xl" flush>
      <div className="flex h-[min(680px,72vh)] min-h-0 flex-col">
        <div className="relative mx-6 mb-4">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            autoFocus
            autoComplete="off"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('search')}
            className="ps-9"
          />
        </div>

        <div className="flex min-h-0 flex-1 flex-col border-t sm:flex-row">{content}</div>

        <div className="border-t px-6 py-3.5">
          <ToolAddFooter
            selectedLabel={(count) => t('selected', { count })}
            addLabel={(count) => t('addCount', { count })}
            pending={all.filter((entry) => entry.pending.length > 0)}
            busy={save.isPending}
            onClear={() => setSelected([])}
            onCancel={onClose}
            onSubmit={() => save.mutate({ actions: selected, ask: true }, { onSuccess: onClose })}
          />
        </div>
      </div>
    </Modal>
  );
}
