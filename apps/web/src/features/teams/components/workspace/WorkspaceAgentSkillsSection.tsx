'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import AgentSkillLibrary from '../agent-skills/AgentSkillLibrary';
import { SkillCreateDialog } from '../agent-skills/SkillCreateDialog';

// WorkspaceLayout admits only the owner and admins.
export default function WorkspaceAgentSkillsSection({ workspaceId }: { workspaceId: number }) {
  const t = useTranslations('teams.sections.agentSkills');
  const [creating, setCreating] = useState(false);
  const library = { workspaceId };
  return (
    <>
      <AgentSkillLibrary
        header={{
          title: t('title'),
          description: t('workspaceDescription'),
          docs: 'skills',
          wide: true,
        }}
        library={library}
        permissions={{ edit: true, delete: true }}
        onCreate={() => setCreating(true)}
      />
      {creating && <SkillCreateDialog library={library} onClose={() => setCreating(false)} />}
    </>
  );
}
