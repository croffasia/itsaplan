import { useRef, useState } from 'react';
import { ArrowUp } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useShell } from '@/context/shellContext';
import { useAgentCreateTeams } from '@/hooks/useAgentCreateTeams';
import { useSession } from '@/lib/auth-client';
import { useAgentAccessQuery, useHomeChatAgentsQuery } from '@/services/aiAgents.service';
import { offersChat } from '@/utils/chatAgents';
import { Button } from '@/components/ui/button';
import { HOME_ASK_CARD } from '../utils/homeAskCard';
import HomeAgentPicker from './HomeAgentPicker';
import HomeAskEmpty from './HomeAskEmpty';

const SUGGESTIONS = ['changed', 'weekly', 'overdue'] as const;

// The question box of the home page, for whoever may chat with an agent in some project.
// A suggested question fills the box to edit before sending. Sending opens the agents panel
// over the whole page with the question sent; the box stays out of sight while it is open.
export default function HomeAsk() {
  const t = useTranslations('home.ask');
  const { onChatWithAgent, agentsPanelOpen, onCreateAgent } = useShell();
  const access = useAgentAccessQuery().data;
  const agentsQuery = useHomeChatAgentsQuery(!!access?.chat);
  const teams = useAgentCreateTeams();
  const userId = useSession().data?.user.id ?? null;
  const agents = (agentsQuery.data ?? []).filter((agent) => offersChat(agent, userId));
  const [agentId, setAgentId] = useState<number | null>(null);
  const [prompt, setPrompt] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const agent = agents.find((one) => one.id === agentId) ?? agents[0] ?? null;

  if (!access?.chat || agentsPanelOpen || !agentsQuery.isSuccess) return null;
  const create = onCreateAgent && teams.length > 0 ? onCreateAgent : null;
  if (!agent) return <HomeAskEmpty teams={teams} onCreate={create} />;

  const text = prompt.trim();
  const send = () => {
    if (!text) return;
    onChatWithAgent(agent.id, { prompt: text, fullscreen: true });
    setPrompt('');
  };

  return (
    <div className="flex flex-col gap-3">
      <form
        className={HOME_ASK_CARD}
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <input
          ref={input}
          dir={prompt ? 'auto' : undefined}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder={t('placeholder')}
          aria-label={t('placeholder')}
          className="bg-transparent px-1 text-base outline-none placeholder:text-muted-foreground"
        />
        <div className="flex items-center gap-2">
          <HomeAgentPicker
            agents={agents}
            selected={agent}
            teams={teams}
            onSelect={setAgentId}
            onCreateAgent={create}
          />
          <Button
            type="submit"
            size="icon-sm"
            className="ms-auto rounded-lg disabled:opacity-40"
            disabled={!text}
            aria-label={t('send')}
          >
            <ArrowUp />
          </Button>
        </div>
      </form>
      <div className="flex flex-wrap gap-2">
        {SUGGESTIONS.map((key) => (
          <Button
            key={key}
            variant="ghost"
            size="sm"
            className="px-3 font-normal text-muted-foreground"
            onClick={() => {
              setPrompt(t(`suggestions.${key}`));
              input.current?.focus();
            }}
          >
            {t(`suggestions.${key}`)}
          </Button>
        ))}
      </div>
    </div>
  );
}
