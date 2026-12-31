import { useState } from 'react';
import { toast } from 'sonner';
import { useTranslations } from 'next-intl';
import type { ResourcePermissions } from '@/lib/api/endpoints/roles';
import type { IntegrationCredential, IntegrationMeta } from '@/lib/api/endpoints/integrations';
import { useDeleteCredential, useRefreshMcpServerTools } from '@/services/integrations.service';
import { Table, TableBody, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { integrationOf } from '@/utils/integrationLabels';
import ConfirmDialog from '@/components/common/overlay/ConfirmDialog';
import { CredentialDialog } from './CredentialDialog';
import { CredentialRow } from './CredentialRow';
import TeamIntegrationsNoMatch from './TeamIntegrationsNoMatch';

// One page of the team's stored credentials as a table. Editing happens in a dialog;
// deleting confirms first. Adding is done from the tab header.
export default function TeamIntegrations({
  teamId,
  catalog,
  credentials,
  permissions,
  searchTerm,
}: {
  teamId: number;
  catalog: IntegrationMeta[];
  credentials: IntegrationCredential[];
  permissions: ResourcePermissions;
  searchTerm: string | undefined;
}) {
  const t = useTranslations('teams.integrations');
  const tCommon = useTranslations('common');
  const [editing, setEditing] = useState<IntegrationCredential | null>(null);
  const [deleting, setDeleting] = useState<IntegrationCredential | null>(null);
  const [refreshingId, setRefreshingId] = useState<number | null>(null);
  const deleteCredential = useDeleteCredential(teamId);
  const refreshTools = useRefreshMcpServerTools(teamId);

  async function handleRefresh(credential: IntegrationCredential) {
    setRefreshingId(credential.id);
    try {
      const result = await refreshTools.mutateAsync(credential.id);
      toast.success(t('toolsRefreshed', { count: result.tools.length }));
    } catch {
      // MutationCache shows the error toast.
    } finally {
      setRefreshingId(null);
    }
  }

  return (
    <>
      {credentials.length === 0 ? (
        <TeamIntegrationsNoMatch searchTerm={searchTerm} />
      ) : (
        <div className="overflow-x-auto">
          <Table className="min-w-[560px] table-fixed">
            <colgroup>
              <col className="w-[34%]" />
              <col className="w-[50%]" />
              <col className="w-[16%]" />
            </colgroup>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="text-xs font-medium text-muted-foreground">
                  {t('columns.integration')}
                </TableHead>
                <TableHead className="text-xs font-medium text-muted-foreground">
                  {t('columns.credentials')}
                </TableHead>
                <TableHead className="text-end text-xs font-medium text-muted-foreground">
                  {tCommon('actions')}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {credentials.map((c) => (
                <CredentialRow
                  key={c.id}
                  credential={c}
                  integration={integrationOf(catalog, c.integrationKey)}
                  canEdit={permissions.edit}
                  canDelete={permissions.delete}
                  onEdit={() => setEditing(c)}
                  onDelete={() => setDeleting(c)}
                  onRefresh={
                    permissions.edit && c.integrationKey === 'mcp_server'
                      ? () => void handleRefresh(c)
                      : undefined
                  }
                  refreshing={refreshingId === c.id}
                />
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {editing && (
        <CredentialDialog
          teamId={teamId}
          catalog={catalog}
          existing={editing}
          onClose={() => setEditing(null)}
        />
      )}

      {deleting && (
        <ConfirmDialog
          title={t('delete')}
          confirmLabel={t('delete')}
          onConfirm={async () => {
            await deleteCredential.mutateAsync(deleting.id);
            setDeleting(null);
          }}
          onClose={() => setDeleting(null)}
        >
          <p className="text-sm">
            <span className="font-medium">
              {integrationOf(catalog, deleting.integrationKey).label}
            </span>{' '}
            <bdi className="text-muted-foreground">{deleting.label}</bdi>
          </p>
          <div className="text-sm text-muted-foreground">
            {t('deleteMessage', { kind: integrationOf(catalog, deleting.integrationKey).kind })}
          </div>
        </ConfirmDialog>
      )}
    </>
  );
}
