import { useState } from 'react';
import { Search } from 'lucide-react';
import { toast } from 'sonner';
import { useTranslations } from 'next-intl';
import type { ConfiguredTool } from '@/lib/api/endpoints/agentTools';
import type { IntegrationMeta } from '@/lib/api/endpoints/integrations';
import { useRefreshMcpServerTools } from '@/services/integrations.service';
import Modal from '@/components/common/overlay/Modal';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import { EmptyState } from '@/components/common/page/EmptyState';
import { Input } from '@/components/ui/input';
import { useAddTools } from '../../hooks/useAddTools';
import { credentialKeyOf, toolRail } from '../../utils/toolCatalog';
import { CredentialDialog } from '../integrations/CredentialDialog';
import { ToolAddFooter } from './ToolAddFooter';
import { ToolIntegrationPane } from './ToolIntegrationPane';
import { ToolRailSection } from './ToolRailSection';

// Add configured tools: the integrations on one side, those the team can use now
// first, and the tools of the open one on the other. A selection may span integrations.
// Each integration's tools are added on one of its credentials, picked in the same
// view, or on none when the integration needs no credential. An integration the team
// has no credential for offers to add one, in the credential dialog opened over this one.
// An integration that lists its groups apart is one row that folds an entry per group, all on
// its credential. The recommended ones come first in each section. One that comes with another
// edition is listed last, its tools shown and not selectable.
export function ToolConfigDialog({
  teamId,
  canAddCredential,
  canRefreshMcp = false,
  catalog,
  onAdded,
  onClose,
}: {
  teamId: number;
  canAddCredential: boolean;
  canRefreshMcp?: boolean;
  catalog: IntegrationMeta[];
  // Given the configured tools the dialog added, before it closes.
  onAdded?: (tools: ConfiguredTool[]) => void;
  onClose: () => void;
}) {
  const t = useTranslations('teams.tools');
  const tIntegrations = useTranslations('teams.integrations');
  const refreshMcp = useRefreshMcpServerTools(teamId);
  const tools = useAddTools(teamId, catalog, (added) => {
    onAdded?.(added);
    onClose();
  });
  const { active } = tools;
  const [connecting, setConnecting] = useState<string | null>(null);

  async function handleRefreshMcp(credentialId: number) {
    try {
      const result = await refreshMcp.mutateAsync(credentialId);
      toast.success(tIntegrations('toolsRefreshed', { count: result.tools.length }));
    } catch {
      // MutationCache shows the error toast.
    }
  }
  const rail = {
    activeKey: active?.integration.key ?? null,
    searching: tools.query.trim() !== '',
    onOpen: tools.open,
  };
  // The entries of a row share its integration's credential, so they share its section.
  const rows = toolRail(tools.entries);
  const ready = rows.filter((r) => r.entries[0].ready);
  const locked = rows.filter((r) => r.entries[0].integration.locked);
  const missing = rows.filter((r) => !r.entries[0].ready && !r.entries[0].integration.locked);

  return (
    <Modal
      title={t('add')}
      onClose={onClose}
      wide="xl"
      flush
      footer={
        <ToolAddFooter
          selectedLabel={(count) => t('selectedCount', { count })}
          addLabel={(count) => t('addCount', { count })}
          pending={tools.pending}
          busy={tools.busy}
          onClear={tools.clear}
          onCancel={onClose}
          onSubmit={tools.submit}
        />
      }
    >
      <div className="flex h-[min(680px,72vh)] min-h-0 flex-col">
        <div className="relative mx-6 my-4">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            autoFocus
            autoComplete="off"
            value={tools.query}
            onChange={(e) => tools.setQuery(e.target.value)}
            placeholder={t('search')}
            className="ps-9"
          />
        </div>

        <div className="flex min-h-0 flex-1 flex-col border-t sm:flex-row">
          {tools.loading ? (
            <ListSkeleton rows={6} className="flex-1 p-4" />
          ) : !active ? (
            <EmptyState
              title={t('nothingFound')}
              description={t('noMatches', { query: tools.query.trim() })}
            />
          ) : (
            <>
              <nav className="max-h-40 shrink-0 overflow-y-auto border-b px-2 pb-2 sm:max-h-none sm:w-64 sm:border-e sm:border-b-0">
                <ToolRailSection title={t('readyToUse')} rows={ready} {...rail} />
                <ToolRailSection title={t('needsCredential')} rows={missing} {...rail} />
                <ToolRailSection title={t('lockedSection')} rows={locked} {...rail} />
              </nav>
              <ToolIntegrationPane
                entry={active}
                selected={tools.selected}
                onAddCredential={
                  canAddCredential
                    ? () => setConnecting(credentialKeyOf(active.integration))
                    : undefined
                }
                onRefreshMcp={
                  canRefreshMcp && active.integration.fixedCredentialId != null
                    ? () => void handleRefreshMcp(active.integration.fixedCredentialId!)
                    : undefined
                }
                refreshingMcp={refreshMcp.isPending}
                onToggle={tools.toggle}
                onCredential={(id) => tools.setCredential(credentialKeyOf(active.integration), id)}
              />
            </>
          )}
        </div>
      </div>
      {connecting && (
        <CredentialDialog
          teamId={teamId}
          catalog={catalog}
          existing={null}
          integration={connecting}
          onClose={(created) => {
            if (created) tools.setCredential(created.integrationKey, created.id);
            setConnecting(null);
          }}
        />
      )}
    </Modal>
  );
}
