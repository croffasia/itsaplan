import { relations } from 'drizzle-orm';
import { user } from './auth';
import {
  aiAgent,
  customField,
  customFieldOption,
  issueTemplate,
  issueTemplateLabel,
  issueType,
  label,
  labelGroup,
  project,
  projectColumn,
  projectMember,
  team,
  teamRole,
  workspace,
} from './app';

// The relations db.query reads a project's setup through, so the setup of any number of
// projects is one query. A many relation needs the one relation back on the other table.

export const projectRelations = relations(project, ({ one, many }) => ({
  team: one(team, { fields: [project.teamId], references: [team.id] }),
  columns: many(projectColumn),
  issueTypes: many(issueType),
  labels: many(label),
  labelGroups: many(labelGroup),
  customFields: many(customField),
  issueTemplates: many(issueTemplate),
  members: many(projectMember),
}));

export const teamRelations = relations(team, ({ one }) => ({
  workspace: one(workspace, { fields: [team.workspaceId], references: [workspace.id] }),
}));

export const projectColumnRelations = relations(projectColumn, ({ one }) => ({
  project: one(project, { fields: [projectColumn.projectId], references: [project.id] }),
}));

export const issueTypeRelations = relations(issueType, ({ one }) => ({
  project: one(project, { fields: [issueType.projectId], references: [project.id] }),
}));

export const labelRelations = relations(label, ({ one }) => ({
  project: one(project, { fields: [label.projectId], references: [project.id] }),
}));

export const labelGroupRelations = relations(labelGroup, ({ one }) => ({
  project: one(project, { fields: [labelGroup.projectId], references: [project.id] }),
}));

export const customFieldRelations = relations(customField, ({ one, many }) => ({
  project: one(project, { fields: [customField.projectId], references: [project.id] }),
  options: many(customFieldOption),
}));

export const customFieldOptionRelations = relations(customFieldOption, ({ one }) => ({
  field: one(customField, { fields: [customFieldOption.fieldId], references: [customField.id] }),
}));

export const issueTemplateRelations = relations(issueTemplate, ({ one, many }) => ({
  project: one(project, { fields: [issueTemplate.projectId], references: [project.id] }),
  labels: many(issueTemplateLabel),
}));

export const issueTemplateLabelRelations = relations(issueTemplateLabel, ({ one }) => ({
  template: one(issueTemplate, {
    fields: [issueTemplateLabel.templateId],
    references: [issueTemplate.id],
  }),
}));

// An agent's bot user holds a project_member row too; `agent` tells it apart.
export const projectMemberRelations = relations(projectMember, ({ one }) => ({
  project: one(project, { fields: [projectMember.projectId], references: [project.id] }),
  user: one(user, { fields: [projectMember.userId], references: [user.id] }),
  teamRole: one(teamRole, { fields: [projectMember.roleId], references: [teamRole.id] }),
  agent: one(aiAgent, { fields: [projectMember.userId], references: [aiAgent.userId] }),
}));
