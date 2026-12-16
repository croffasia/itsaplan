'use client';

import { useTranslations } from 'next-intl';
import type { AiAgent } from '@/lib/api/endpoints/agents';
import { useAiAgentAvatar } from '@/services/aiAgents.service';
import AvatarUpload from '@/components/common/AvatarUpload';
import AgentMark from '@/components/common/agent-chat/AgentMark';
import { useAgentSection } from '../../context/agentSection';

// Saved at once, apart from the form's Save: the API stores the image as it is picked.
export default function AgentAvatarField({ agent }: { agent: AiAgent }) {
  const t = useTranslations('common.avatar');
  const { teamId } = useAgentSection();
  const avatar = useAiAgentAvatar(teamId, agent.id);
  return (
    <div className="space-y-1.5">
      <span className="text-sm font-medium">{t('title')}</span>
      <AvatarUpload
        preview={<AgentMark name={agent.name} image={agent.image} className="size-16 text-lg" />}
        hasImage={!!agent.image}
        onUpload={avatar.upload}
        onRemove={avatar.remove}
      />
    </div>
  );
}
