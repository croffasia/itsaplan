import { Star } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { IntegrationIcon } from '@/components/common/IntegrationIcon';
import { Badge } from '@/components/ui/badge';
import type { ToolIntegrationEntry } from '../../hooks/useAddTools';
import { integrationLabelOf, toolSections } from '../../utils/toolCatalog';
import { IntegrationWebsiteLink } from '../IntegrationWebsiteLink';
import { ToolLockedNotice } from '../ToolLockedNotice';
import { ToolCredentialBar } from './ToolCredentialBar';
import { ToolCredentialNotice } from './ToolCredentialNotice';
import { ToolSectionList } from './ToolSectionList';
import { ToolSelectAllButton } from './ToolSelectAllButton';

// The open integration of the add-tool dialog: its tools by group, and the credential
// they are added on.
export function ToolIntegrationPane({
  entry,
  selected,
  onAddCredential,
  onToggle,
  onCredential,
}: {
  entry: ToolIntegrationEntry;
  selected: string[];
  // Left out for a member who may not add a credential.
  onAddCredential?: () => void;
  onToggle: (toolKeys: string[], on: boolean) => void;
  onCredential: (credentialId: number | null) => void;
}) {
  const t = useTranslations('teams.tools');
  const { integration, tools, added, ready } = entry;
  const total = integration.tools.length;
  // A group listed apart is named with its integration, whose credential it takes.
  const owner = integrationLabelOf(integration);
  const title = owner === integration.label ? owner : `${owner} · ${integration.label}`;

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="flex items-center gap-3 px-4 pt-5 pb-3 sm:px-6">
        <IntegrationIcon integration={{ ...integration, kind: 'tool' }} />
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-2">
            <h3 className="truncate text-sm font-semibold text-foreground">{title}</h3>
            {/* Marked on the integration, so not on each group listed apart. */}
            {integration.recommended && !integration.of && (
              <Badge variant="secondary" className="shrink-0 text-[10px] font-normal">
                <Star aria-hidden className="fill-current text-amber-500" />
                {t('recommended')}
              </Badge>
            )}
          </div>
          {integration.description && (
            <p className="text-xs text-muted-foreground">{integration.description}</p>
          )}
          <p className="text-xs text-muted-foreground/70">
            {tools.length < total
              ? t('matchCount', { shown: tools.length, total })
              : t('toolCount', { count: total })}
          </p>
        </div>
        {ready && (
          <ToolSelectAllButton
            tools={tools.filter((o) => !added.includes(o.toolKey))}
            selected={selected}
            onToggle={onToggle}
          />
        )}
        {integration.website && (
          <IntegrationWebsiteLink integration={owner} href={integration.website} />
        )}
      </div>
      {integration.locked && <ToolLockedNotice integration={owner} className="mx-4 mb-2 sm:mx-6" />}
      {!ready && !integration.locked && (
        <ToolCredentialNotice integration={owner} onAdd={onAddCredential} />
      )}
      <div className="min-h-0 flex-1 overflow-y-auto px-2 sm:px-4">
        {toolSections(tools).map((section) => (
          <ToolSectionList
            key={section.group ?? ''}
            section={section}
            selectable={ready}
            added={added}
            selected={selected}
            onToggle={onToggle}
          />
        ))}
      </div>
      <ToolCredentialBar
        entry={entry}
        onCredential={onCredential}
        onAddCredential={onAddCredential}
      />
    </div>
  );
}
