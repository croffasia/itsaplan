import { z } from 'zod';
import type { CustomToolEntry } from '../../types';
import {
  escapeQuickActions,
  gitlabRequest,
  issueInput,
  issueRef,
  projectInput,
  projectPath,
  QUICK_ACTIONS_NOTE,
} from './client';

export const gitlabCommentIssue: CustomToolEntry = {
  key: 'gitlab_comment_issue',
  effect: 'send',
  group: 'Issues',
  label: 'GitLab Comment Issue',
  description: `Comment on an issue in a GitLab project. The text is markdown. ${QUICK_ACTIONS_NOTE} Returns the id of the new comment.`,
  inputSchema: z.object({
    project: projectInput,
    issue: issueInput,
    body: z.string().min(1).describe('The comment text, as markdown.'),
  }),
  execute: async (credential, input) => {
    const note = await gitlabRequest<{ id?: number }>(
      credential,
      'POST',
      `${projectPath(input.project)}/issues/${issueRef(input.issue)}/notes`,
      { body: escapeQuickActions(input.body) },
    );
    return { id: note.id ?? null };
  },
};
