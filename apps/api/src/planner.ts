import { Elysia } from 'elysia';
import { HttpError, errorAnswer } from './shared/lib';
import {
  applyPrivateErrorHeaders,
  isPrivateRawAttachmentPath,
} from './modules/attachments/storage';
import { authContext } from './shared/auth-context';
import { projectRoutes } from './modules/projects';
import { teamRoutes } from './modules/teams';
import { workspaceRoutes } from './modules/workspaces';
import { slugRoutes } from './modules/slugs';
import { memberRoutes } from './modules/members';
import { roleRoutes } from './modules/roles';
import { inviteRoutes } from './modules/invites';
import { joinRequestRoutes } from './modules/join-requests';
import { columnRoutes } from './modules/columns';
import { issueTypeRoutes } from './modules/issue-types';
import { labelRoutes } from './modules/labels';
import { aiAgentRoutes } from './modules/agents/core';
import { integrationRoutes } from './modules/agents/integrations';
import { agentSkillRoutes } from './modules/agents/skills';
import { workspaceSkillRoutes } from './modules/agents/skills/workspace';
import { agentToolRoutes } from './modules/agents/tools';
import { agentApprovalRoutes } from './modules/agents/approvals';
import { approvalGate } from './modules/agents/approvals/gate';
import { customFieldRoutes } from './modules/custom-fields';
import { issueTemplateRoutes } from './modules/issue-templates';
import { projectTemplateRoutes } from './modules/project-templates';
import { issueRoutes } from './modules/issues';
import { initiativeRoutes } from './modules/initiatives';
import { cycleRoutes } from './modules/cycles';
import { attachmentRoutes } from './modules/attachments';
import { chatAttachmentRoutes } from './modules/chat-attachments';
import { importRoutes } from './modules/imports';
import { importExportRoutes } from './modules/import-export';
import { avatarRoutes } from './modules/avatars';
import { viewRoutes } from './modules/views';
import { boardRoutes } from './modules/boards';
import { favoriteRoutes } from './modules/favorites';
import { shareRoutes } from './modules/share';
import { actionRoutes } from './modules/actions';
import { webhookRoutes } from './modules/webhooks';
import { gitAccountRoutes, gitSettingsRoutes } from './modules/git';
import { dashboardRoutes } from './modules/dashboards';
import { homeDashboardRoutes } from './modules/home-dashboards';
import { noteBoardRoutes } from './modules/note-boards';
import { documentRoutes } from './modules/documents';
import { mentionRoutes } from './modules/mentions';
import { analyticsRoutes } from './modules/analytics';
import { homeAnalyticsRoutes } from './modules/analytics/home';
import { chartRoutes } from './modules/charts';
import { settingsRoutes } from './modules/settings';
import { godRoutes } from './modules/god';
import { agentScheduleRoutes } from './modules/agents/schedules';
import { modelPriceRoutes } from './modules/agents/prices';
import { runnerQueueRoutes } from './modules/agents/queue';
import { agentRunnerRoutes } from './modules/agents/runner';
import { agentChatRoutes } from './modules/agents/chat';
import { agentInvocationRoutes } from './modules/agents/invocation';
import { notificationRoutes } from './modules/notifications';
import { discussionRoutes } from './modules/discussions';
import { notificationSettingsRoutes } from './modules/notification-settings';
import { notificationPreferenceRoutes } from './modules/notification-preferences';
import { userPreferenceRoutes } from './modules/user-preferences';
import { connectedAppRoutes } from './modules/connected-apps';
import { telegramRoutes } from './modules/telegram';
import { slackRoutes } from './modules/slack';
import { discordRoutes } from './modules/discord';
import { pushRoutes } from './modules/push';
import { syncRoutes } from './modules/sync';
import { linkPreviewRoutes } from './modules/link-previews';

// The planner API: projects and their columns, issue types, labels, AI agents,
// custom fields, issues, attachments, saved views, and actions. Mounted on the
// main app in ./index.ts.
//
// Every route requires a better-auth session (the shared authContext plugin each
// feature uses); the only exception is the public raw attachment route. The web
// client sends the session cookie with `credentials: "include"`.
//
// Errors are normalized to a { error } JSON body: HttpError carries its own
// status; a Postgres unique_violation becomes 409; request-body validation
// failures become 400; anything else is a 500 with the error logged.
export const planner = new Elysia({ name: 'planner' })
  .use(authContext)
  .onError({ as: 'global' }, ({ code, error, path, set }) => {
    const answer = errorAnswer(code, error);
    if (answer.status === 500) console.error('[planner] unhandled error:', error);
    if (error instanceof HttpError && error.headers) Object.assign(set.headers, error.headers);
    if (
      (answer.status === 401 || answer.status === 403 || answer.status === 404) &&
      isPrivateRawAttachmentPath(path)
    ) {
      applyPrivateErrorHeaders(set.headers);
    }
    set.status = answer.status;
    return answer.body;
  })
  .use(approvalGate)
  .use(projectRoutes)
  .use(teamRoutes)
  .use(projectTemplateRoutes)
  .use(workspaceRoutes)
  .use(slugRoutes)
  .use(memberRoutes)
  .use(roleRoutes)
  .use(inviteRoutes)
  .use(joinRequestRoutes)
  .use(columnRoutes)
  .use(issueTypeRoutes)
  .use(labelRoutes)
  .use(aiAgentRoutes)
  .use(integrationRoutes)
  .use(agentSkillRoutes)
  .use(workspaceSkillRoutes)
  .use(agentToolRoutes)
  .use(agentApprovalRoutes)
  .use(customFieldRoutes)
  .use(issueTemplateRoutes)
  .use(issueRoutes)
  .use(initiativeRoutes)
  .use(cycleRoutes)
  .use(attachmentRoutes)
  .use(chatAttachmentRoutes)
  .use(importRoutes)
  .use(importExportRoutes)
  .use(avatarRoutes)
  .use(viewRoutes)
  .use(boardRoutes)
  .use(favoriteRoutes)
  .use(shareRoutes)
  .use(actionRoutes)
  .use(webhookRoutes)
  .use(gitSettingsRoutes)
  .use(gitAccountRoutes)
  .use(agentScheduleRoutes)
  .use(modelPriceRoutes)
  .use(agentRunnerRoutes)
  .use(runnerQueueRoutes)
  .use(agentChatRoutes)
  .use(agentInvocationRoutes)
  .use(dashboardRoutes)
  .use(homeDashboardRoutes)
  .use(noteBoardRoutes)
  .use(documentRoutes)
  .use(mentionRoutes)
  .use(analyticsRoutes)
  .use(homeAnalyticsRoutes)
  .use(chartRoutes)
  .use(notificationRoutes)
  .use(discussionRoutes)
  .use(notificationSettingsRoutes)
  .use(notificationPreferenceRoutes)
  .use(userPreferenceRoutes)
  .use(connectedAppRoutes)
  .use(telegramRoutes)
  .use(slackRoutes)
  .use(discordRoutes)
  .use(pushRoutes)
  .use(syncRoutes)
  .use(linkPreviewRoutes)
  .use(settingsRoutes)
  .use(godRoutes);
