import {
  BadgeDollarSign,
  BookText,
  Clock3,
  Coins,
  Hash,
  Info,
  LayoutTemplate,
  Mail,
  MessagesSquare,
  Send,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useWorkspaceSections } from '@/cloud';
import type { WorkspaceSummary } from '@/lib/api/endpoints/workspaces';
import type { WorkspaceSection } from '../types/workspaceSection';

// In menu order: the first entry is the page a workspace opens on (WorkspaceFirstSection),
// and the AI sections are listed in the order AI Team shows them.
// Only the workspace's owner and its admins open them (WorkspaceLayout), and both read
// what the agents spent, keep its project templates and set the model prices it is costed at.
export function useWorkspaceSettingsSections(workspace: WorkspaceSummary): WorkspaceSection[] {
  const t = useTranslations('teams.workspace');
  const tSections = useTranslations('teams.sections');
  return useWorkspaceSections(workspace, [
    { id: 'queue', label: t('queue.title'), icon: Clock3, group: 'ai' },
    { id: 'agent-usage', label: t('agentUsage.title'), icon: Coins, group: 'ai' },
    {
      id: 'templates',
      label: tSections('templates.title'),
      icon: LayoutTemplate,
      group: 'overview',
    },
    { id: 'info', label: t('general'), icon: Info, group: 'workspace' },
    { id: 'members', label: t('members.title'), icon: Users, group: 'workspace' },
    { id: 'managers', label: t('managers.title'), icon: ShieldCheck, group: 'workspace' },
    { id: 'agent-skills', label: tSections('agentSkills.title'), icon: BookText, group: 'ai' },
    { id: 'model-prices', label: t('modelPrices.title'), icon: BadgeDollarSign, group: 'ai' },
    // They carry the secrets of the services notifications go through, so only the owner opens
    // them.
    ...(workspace.role === 'owner'
      ? [
          { id: 'email', label: t('email.title'), icon: Mail, group: 'integrations' as const },
          {
            id: 'telegram',
            label: t('telegram.title'),
            icon: Send,
            group: 'integrations' as const,
          },
          { id: 'slack', label: t('slack.title'), icon: Hash, group: 'integrations' as const },
          {
            id: 'discord',
            label: t('discord.title'),
            icon: MessagesSquare,
            group: 'integrations' as const,
          },
        ]
      : []),
  ]);
}
