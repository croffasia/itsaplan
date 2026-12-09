import { Elysia, type DocumentDecoration } from 'elysia';
import { authContext } from '#shared/auth-context';
import { requireUser } from '#shared/access';
import { requiresPermission } from '#shared/guards';
import { homeChatScope } from './core/service';

// The guard of a chat held outside any project, from the home page. Its routes address an
// agent by id alone; the chat works in the projects of the agent where the caller may chat
// with agents, and an agent with none of those reads as missing.
export const homeChatGuard = new Elysia({ name: 'home-chat-guard' }).use(authContext).macro({
  homeChat(_enabled: boolean) {
    return {
      detail: requiresPermission(['ai_agents', 'read']) as DocumentDecoration,
      async resolve({ params, user }) {
        const { agent, projectIds } = await homeChatScope(
          Number((params as { agentId: string }).agentId),
          requireUser(user).id,
        );
        return { chatAgent: agent, chatProjectIds: projectIds };
      },
    };
  },
});
