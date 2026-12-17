'use client';

import { toast } from 'sonner';
import { useTranslations } from 'next-intl';
import SettingsCard from '@/components/common/page/SettingsCard';
import SettingsRow from '@/components/common/page/SettingsRow';
import SettingsSection from '@/components/common/page/SettingsSection';
import UpgradeToProButton from '@/components/common/UpgradeToProButton';
import { Switch } from '@/components/ui/switch';
import GodSectionPage from '../GodSectionPage';
import GodAgentsSection from './GodAgentsSection';
import GodApiDocsSection from './GodApiDocsSection';
import GodApiKeysSection from './GodApiKeysSection';
import GodEmbedSitesSection from './GodEmbedSitesSection';
import GodSharingSection from './GodSharingSection';
import {
  useUpdateInstanceAuthSettings,
  useUpdateInstanceProjectDefaults,
} from '../../services/god.service';
import type {
  AgentSettings,
  ApiDocsSettings,
  ApiKeySettings,
  EmbedSites,
  InstanceAuthSettings,
  SharingSettings,
} from '@/lib/api/endpoints/god';
import type { ProjectDefaults } from '@/lib/api/endpoints/projects';

// Personal workspaces are stored with the auth settings, because sign-up reads them;
// the switch sits here, since it is about how people work, not how they sign in. A block the
// instance turns off comes without its settings, or with its flag off, and is left out.
export default function GodGeneralForm({
  workspaces,
  invites,
  defaults,
  auth,
  agents,
  embed,
  sharing,
  apiDocs,
  apiKeys,
}: {
  workspaces: boolean;
  invites: boolean;
  defaults?: ProjectDefaults;
  auth?: InstanceAuthSettings;
  agents?: AgentSettings;
  embed?: EmbedSites;
  sharing?: SharingSettings;
  apiDocs?: ApiDocsSettings;
  apiKeys?: ApiKeySettings;
}) {
  const t = useTranslations('god.general');
  const update = useUpdateInstanceProjectDefaults();
  const updateAuth = useUpdateInstanceAuthSettings();

  // Single toggles, so each saves on change rather than behind a Save button.
  async function setMcpEnabled(mcpEnabled: boolean) {
    try {
      await update.mutateAsync({ ...defaults, mcpEnabled });
      toast.success(t('saved'));
    } catch {
      // The failure already surfaced through the global mutation error toast.
    }
  }

  async function setPersonalWorkspaces(personalWorkspaces: boolean) {
    try {
      await updateAuth.mutateAsync({ personalWorkspaces });
      toast.success(t('workspacesSaved'));
    } catch {
      // The failure already surfaced through the global mutation error toast.
    }
  }

  async function setInviteSearch(inviteSearch: boolean) {
    try {
      await updateAuth.mutateAsync({ inviteSearch });
      toast.success(t('invitesSaved'));
    } catch {
      // The failure already surfaced through the global mutation error toast.
    }
  }

  return (
    <GodSectionPage slug="general">
      <div className="space-y-10">
        {workspaces && auth && (
          <SettingsSection title={t('workspaces')}>
            <SettingsCard>
              <SettingsRow
                title={t('personalWorkspaces')}
                description={t(
                  auth.personalWorkspacesAvailable
                    ? 'personalWorkspacesHint'
                    : 'personalWorkspacesLocked',
                )}
                control={
                  auth.personalWorkspacesAvailable ? (
                    <Switch
                      checked={auth.personalWorkspaces}
                      disabled={updateAuth.isPending}
                      onCheckedChange={(checked) => void setPersonalWorkspaces(checked)}
                    />
                  ) : (
                    <UpgradeToProButton feature="workspaces" />
                  )
                }
              />
            </SettingsCard>
          </SettingsSection>
        )}

        {invites && auth && (
          <SettingsSection title={t('invites')}>
            <SettingsCard>
              <SettingsRow
                title={t('inviteSearch')}
                description={t('inviteSearchHint')}
                control={
                  <Switch
                    checked={auth.inviteSearch}
                    disabled={updateAuth.isPending}
                    onCheckedChange={(checked) => void setInviteSearch(checked)}
                  />
                }
              />
            </SettingsCard>
          </SettingsSection>
        )}

        {sharing && <GodSharingSection sharing={sharing} />}

        {defaults && (
          <SettingsSection title={t('projectDefaults')}>
            <SettingsCard>
              <SettingsRow
                title={t('mcpEnabled')}
                description={t('mcpEnabledHint')}
                control={
                  <Switch
                    checked={defaults.mcpEnabled}
                    disabled={update.isPending}
                    onCheckedChange={(checked) => void setMcpEnabled(checked)}
                  />
                }
              />
            </SettingsCard>
          </SettingsSection>
        )}

        {agents && <GodAgentsSection agents={agents} />}

        {apiDocs && <GodApiDocsSection settings={apiDocs} />}

        {apiKeys && <GodApiKeysSection settings={apiKeys} />}

        {embed && <GodEmbedSitesSection sites={embed} />}
      </div>
    </GodSectionPage>
  );
}
