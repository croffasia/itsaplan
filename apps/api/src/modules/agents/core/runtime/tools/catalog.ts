// The actions an internal agent can be given, surfaced to the config UI with
// human-readable labels. Two groups:
//
// - AGENT_ACTIONS: actions the user opts an agent into. The enabled subset is stored
//   in ai_agent.tools and becomes the tools the runtime exposes. Mutating actions
//   belong here; so do document and note-board reads, since both are optional
//   project knowledge surfaces.
// - ALWAYS_ON_ACTIONS: actions always granted, so an agent can always see its
//   project and read the files dropped in its chat regardless of which other
//   actions it is allowed to take. Listed only so the UI can show them (always
//   enabled, not editable); their keys are never stored on the agent.
//
// An extension of the api adds actions of its own with setExtraActions, opt-in or
// always on, in a group of the core's or one of its own.
//
// Every key is the name of a route tagged with mcpTool() — the exceptions are
// get_current_date and prepare_issue_import, which have no route behind them (see
// tools/local.ts). What a tool
// accepts and who may call it come from the route itself (see tools/route-tools.ts);
// this file adds the allowlist, the UI copy, and the agent-only overrides (see
// ToolMeta.overrides). An agent's effective rights in a project are the intersection
// of these keys and the role its membership of that project carries.
//
// ToolMeta carries no resource and no action. The permission of an action is the one
// its route asserts and is read off the route (see actionCatalog in route-tools.ts);
// restating it here would be a second list that drifts from the guards silently.

export interface ToolMeta {
  key: string;
  // issues, initiatives, cycles, documents, notes, project, or an extension's own.
  group: string;
  label: string;
  // Shown in the config UI next to the label.
  description: string;
  // True for the read-only actions that are always granted and cannot be toggled off.
  always: boolean;
  // Route tools that come with the action, such as the read an update cannot do without.
  needs?: string[];
  // An extension's action while what runs it is off: listed, given to no agent.
  locked?: boolean;
  // What the agent's copy of the tool changes about the route: `description` is the
  // text the model reads instead of the route's own, `hide` are arguments it may not
  // set (dropped from the tool's schema and from its calls). An MCP client is
  // unaffected and still gets the route's full schema and wording.
  overrides?: { description?: string; hide?: string[] };
}

// Told to the model on both note board writes: it lays a canvas out without seeing
// it, so unsized cards clip their text and unspaced ones land on top of each other.
const CARD_LAYOUT =
  'Give each card a `width` and `height` its text fits in — 260×220 holds a short note, longer text needs more — and space `position` so cards do not overlap.';

export const AGENT_ACTIONS: ToolMeta[] = [
  {
    key: 'create_issue',
    group: 'issues',
    label: 'Create issues',
    description: 'Create new work items in the project.',
    always: false,
  },
  {
    key: 'update_issue',
    group: 'issues',
    label: 'Update issues',
    description:
      "Change an issue's state, type, initiative, cycle, assignee, delegate, details, priority, dates, or labels.",
    always: false,
  },
  {
    key: 'delete_issue',
    group: 'issues',
    label: 'Delete issues',
    description: 'Permanently delete issues and everything attached to them.',
    always: false,
  },
  {
    key: 'add_comment',
    group: 'issues',
    label: 'Comment on issues',
    description: 'Post comments on issues as this agent.',
    always: false,
  },
  {
    key: 'set_issue_field_value',
    group: 'issues',
    label: 'Set custom field values',
    description: 'Set custom field values on an issue.',
    always: false,
  },
  {
    key: 'link_issues',
    group: 'issues',
    label: 'Link issues',
    description: 'Mark an issue as blocking, blocked by, duplicating, or related to another one.',
    always: false,
  },
  {
    key: 'unlink_issues',
    group: 'issues',
    label: 'Unlink issues',
    description: 'Remove a relation between two issues.',
    always: false,
  },
  {
    key: 'create_worklog',
    group: 'issues',
    label: 'Log time',
    description: 'Log the time spent on an issue, for example what a run of this agent took.',
    always: false,
  },
  {
    key: 'add_attachment',
    group: 'issues',
    label: 'Add attachments',
    description: 'Attach a file to an issue from a URL or inline content.',
    always: false,
  },
  {
    key: 'delete_attachment',
    group: 'issues',
    label: 'Delete attachments',
    description: 'Delete file attachments from issues.',
    always: false,
  },
  {
    key: 'prepare_issue_import',
    group: 'issues',
    label: 'Import issues from files',
    description: 'Turn a table attached in the chat (.xlsx, .csv, .docx) into issues.',
    always: false,
  },
  {
    key: 'create_checklist',
    group: 'issues',
    label: 'Add checklists',
    description: 'Add a checklist to an issue. It starts empty; its items are added separately.',
    always: false,
  },
  {
    key: 'create_checklist_item',
    group: 'issues',
    label: 'Add checklist items',
    description: 'Append an item to a checklist on an issue.',
    always: false,
  },
  {
    key: 'create_checklist_items',
    group: 'issues',
    label: 'Add checklist items in bulk',
    description: 'Append up to 100 items to a checklist in one operation.',
    always: false,
  },
  {
    key: 'update_checklist_item',
    group: 'issues',
    label: 'Update checklist items',
    description: "Change a checklist item's text, tick it off, or untick it.",
    always: false,
  },
  {
    key: 'delete_checklist_item',
    group: 'issues',
    label: 'Delete checklist items',
    description: 'Remove one item from a checklist.',
    always: false,
  },
  {
    key: 'create_initiative',
    group: 'initiatives',
    label: 'Create initiatives',
    description: 'Create initiatives in the project.',
    always: false,
  },
  {
    key: 'update_initiative',
    group: 'initiatives',
    label: 'Update initiatives',
    description: 'Change initiative details, status, owner, dates, and labels.',
    always: false,
  },
  {
    key: 'delete_initiative',
    group: 'initiatives',
    label: 'Delete initiatives',
    description: 'Permanently delete initiatives.',
    always: false,
  },
  {
    key: 'add_initiative_comment',
    group: 'initiatives',
    label: 'Comment on initiatives',
    description: 'Post comments on initiatives as this agent.',
    always: false,
  },
  {
    key: 'create_cycle',
    group: 'cycles',
    label: 'Create cycles',
    description: 'Create cycles in the project.',
    always: false,
  },
  {
    key: 'update_cycle',
    group: 'cycles',
    label: 'Update cycles',
    description: 'Change a cycle’s name, description, and dates.',
    always: false,
  },
  {
    key: 'delete_cycle',
    group: 'cycles',
    label: 'Delete cycles',
    description: 'Permanently delete cycles. Their issues stay, without a cycle.',
    always: false,
  },
  {
    key: 'transfer_cycle_issues',
    group: 'cycles',
    label: 'Transfer cycle issues',
    description: "Move a cycle's unfinished issues to another cycle, or off any cycle.",
    always: false,
  },
  {
    key: 'list_documents',
    group: 'documents',
    label: 'List documents',
    description: 'List and search the shared project Docs tree.',
    always: false,
  },
  {
    key: 'get_document',
    group: 'documents',
    label: 'Read documents',
    description: 'Read a shared project document and its Markdown content.',
    always: false,
  },
  {
    key: 'create_document',
    group: 'documents',
    label: 'Create documents',
    description: 'Create shared project documents and nested pages.',
    always: false,
  },
  {
    key: 'update_document',
    group: 'documents',
    label: 'Update documents',
    description: 'Edit document titles, Markdown content, nesting, and order.',
    always: false,
  },
  {
    key: 'delete_document',
    group: 'documents',
    label: 'Delete documents',
    description: 'Permanently delete documents this agent owns.',
    always: false,
  },
  // The agent cannot select text, so its copy starts threads on the whole document and replies.
  {
    key: 'add_document_comment',
    group: 'documents',
    label: 'Comment on documents',
    description: 'Start a comment thread on a whole document, or reply in a thread, as this agent.',
    always: false,
    overrides: {
      hide: ['quote', 'from', 'to', 'version'],
      description:
        'Comment on a whole document, or reply in a comment thread of it. To reply, `parentId` is the id of the first comment of the thread.',
    },
  },
  {
    key: 'list_document_comments',
    group: 'documents',
    label: 'Read document comments',
    description: 'Read the comment threads of documents.',
    always: false,
  },
  {
    key: 'update_document_comment',
    group: 'documents',
    label: 'Edit document comments',
    description: "Edit this agent's own comments, and resolve or reopen threads.",
    always: false,
  },
  {
    key: 'list_document_issues',
    group: 'documents',
    label: "List a document's issues",
    description: 'See which issues are linked to a document.',
    always: false,
  },
  {
    key: 'list_issue_documents',
    group: 'documents',
    label: "List an issue's documents",
    description: 'See which documents are linked to an issue.',
    always: false,
  },
  {
    key: 'link_document_issue',
    group: 'documents',
    label: 'Link documents to issues',
    description: 'Link a document to an issue in the project.',
    always: false,
  },
  {
    key: 'unlink_document_issue',
    group: 'documents',
    label: 'Unlink documents from issues',
    description: 'Remove the link between a document and an issue.',
    always: false,
  },
  {
    key: 'list_initiative_documents',
    group: 'documents',
    label: "List an initiative's documents",
    description: 'See which documents are linked to an initiative.',
    always: false,
  },
  {
    key: 'list_document_initiatives',
    group: 'documents',
    label: "List a document's initiatives",
    description: 'See which initiatives are linked to a document.',
    always: false,
  },
  {
    key: 'link_document_initiative',
    group: 'documents',
    label: 'Link documents to initiatives',
    description: 'Link a document to an initiative in the project.',
    always: false,
  },
  {
    key: 'unlink_document_initiative',
    group: 'documents',
    label: 'Unlink documents from initiatives',
    description: 'Remove the link between a document and an initiative.',
    always: false,
  },
  {
    key: 'list_document_assets',
    group: 'documents',
    label: 'List document files',
    description: 'See the images and files of a document.',
    always: false,
  },
  {
    key: 'view_document_asset',
    group: 'documents',
    label: 'Open document files',
    description: 'Open an image or file of a document.',
    always: false,
  },
  {
    key: 'add_document_asset',
    group: 'documents',
    label: 'Add document files',
    description: 'Add an image or file to a document from a URL or inline content.',
    always: false,
  },
  {
    key: 'add_document_asset_from_chat',
    group: 'documents',
    label: 'Add chat files to documents',
    description: 'Copy a file attached in the chat into a document.',
    always: false,
  },
  {
    key: 'delete_document_asset',
    group: 'documents',
    label: 'Delete document files',
    description: 'Permanently delete images and files from documents this agent owns.',
    always: false,
  },
  {
    key: 'list_document_revisions',
    group: 'documents',
    label: 'List document versions',
    description: 'See the saved versions of a document.',
    always: false,
  },
  {
    key: 'get_document_revision',
    group: 'documents',
    label: 'Read document versions',
    description: 'Read the content of a saved version.',
    always: false,
  },
  {
    key: 'restore_document_revision',
    group: 'documents',
    label: 'Restore document versions',
    description: 'Bring back a saved version as the current one.',
    always: false,
  },
  {
    key: 'archive_document',
    group: 'documents',
    label: 'Archive documents',
    description: 'Archive a document this agent owns, with its nested pages.',
    always: false,
  },
  {
    key: 'restore_document',
    group: 'documents',
    label: 'Restore documents',
    description: 'Bring back an archived document this agent owns, with its nested pages.',
    always: false,
  },
  {
    key: 'duplicate_document',
    group: 'documents',
    label: 'Duplicate documents',
    description: 'Copy a document into a new one owned by this agent.',
    always: false,
  },
  {
    key: 'lock_document',
    group: 'documents',
    label: 'Lock documents',
    description: 'Lock a document this agent owns against changes.',
    always: false,
  },
  {
    key: 'unlock_document',
    group: 'documents',
    label: 'Unlock documents',
    description: 'Unlock a document this agent owns so it can be changed again.',
    always: false,
  },
  {
    key: 'export_document',
    group: 'documents',
    label: 'Export documents',
    description: 'Get a document as a Markdown file.',
    always: false,
  },
  {
    key: 'set_document_access',
    group: 'documents',
    label: 'Change document access',
    description: 'Make a document this agent owns private, or share it with the project.',
    always: false,
  },
  {
    key: 'transfer_document_ownership',
    group: 'documents',
    label: 'Transfer document ownership',
    description: 'Hand a document this agent owns over to another project member.',
    always: false,
  },
  {
    key: 'list_note_boards',
    group: 'notes',
    label: 'List note boards',
    description: 'List and search the note boards the agent can see.',
    always: false,
    overrides: {
      description:
        'The note boards in this project. `q` filters by name; `limit` (10 by default, 50 at most) and `offset` page the result. Cards are omitted — read a board with `get_note_board` to get them.',
    },
  },
  {
    key: 'get_note_board',
    group: 'notes',
    label: 'Read a note board',
    description: 'View one board with all of its notes and the connections between them.',
    always: false,
  },
  // `visibility` is hidden on both writes below, `memberIds` on the update: a board
  // that is not public is visible to its owner and whoever they grant access to,
  // and an agent owns itself, so a non-public board it made would be visible to no
  // person in the project.
  {
    key: 'create_note_board',
    group: 'notes',
    label: 'Create note boards',
    description: 'Create a note board with an optional set of notes.',
    always: false,
    overrides: {
      hide: ['visibility'],
      description:
        'Create a note board every project member can see. Cards go in `canvas` as nodes (see `get_note_board`); a card `body` is markdown and `color` a hex string such as `#FFF9B1`. ' +
        CARD_LAYOUT,
    },
  },
  {
    key: 'update_note_board',
    group: 'notes',
    label: 'Update note boards',
    description: 'Rename a board and add, edit, or remove its notes.',
    always: false,
    // Without the read, an update replacing the canvas whole would delete every card.
    needs: ['get_note_board'],
    overrides: {
      hide: ['visibility', 'memberIds'],
      description:
        'Rename a note board or replace its `canvas`. Adding, editing, connecting, or deleting a card is a change to `canvas` (see `get_note_board`). It is replaced as a whole: read the board first, then send every node and edge that must stay — anything left out is deleted. ' +
        CARD_LAYOUT,
    },
  },
  {
    key: 'delete_note_board',
    group: 'notes',
    label: 'Delete note boards',
    description: 'Permanently delete note boards and all of their notes.',
    always: false,
  },
];

// Always granted to an internal agent so it can read its project and show what it
// found, regardless of which actions it is allowed to take. Listed for the UI only;
// these keys are never stored on the agent (see normalizeToolKeys).
export const ALWAYS_ON_ACTIONS: ToolMeta[] = [
  {
    key: 'create_chart',
    group: 'project',
    label: 'Draw charts',
    description: 'Build a chart to show in the chat instead of writing the numbers out.',
    always: true,
  },
  {
    key: 'get_current_date',
    group: 'project',
    label: 'Read the current date',
    description: 'Get the current date and time to resolve relative dates like today or next week.',
    always: true,
  },
  {
    key: 'get_project',
    group: 'project',
    label: 'Read project setup',
    description: 'View workflow states, issue types, labels, custom fields, and assignees.',
    always: true,
  },
  {
    key: 'list_project_repositories',
    group: 'project',
    label: 'Read connected repositories',
    description: 'List the repositories connected to the project in its settings.',
    always: true,
  },
  {
    key: 'search_issues',
    group: 'issues',
    label: 'Search issues',
    description: 'Find issues by a text query (title, description, number, custom fields).',
    always: true,
  },
  {
    key: 'list_issues',
    group: 'issues',
    label: 'List issues by filters',
    description:
      'List issues filtered by state, type, assignee, priority, label, due date, when they were created or updated, or blocked.',
    always: true,
  },
  {
    key: 'get_issue',
    group: 'issues',
    label: 'Read an issue',
    description: 'View one issue in full, including its custom field values.',
    always: true,
  },
  {
    key: 'list_issue_activity',
    group: 'issues',
    label: 'Read an issue discussion',
    description: "Read an issue's comments and change log, replies included.",
    always: true,
  },
  {
    key: 'get_project_activity',
    group: 'project',
    label: 'Read project activity',
    description: 'Read the comments and changes across all issues of the project, by period.',
    overrides: {
      description:
        'Read project comments and changes by period, with cursor pagination. Text values are previews of at most 1000 UTF-16 code units; truncatedFields names shortened values and their original lengths. Read list_issue_activity for full historical entries, or get_issue for the current description.',
    },
    always: true,
  },
  {
    key: 'list_attachments',
    group: 'issues',
    label: 'List attachments',
    description: 'View the file attachment metadata on an issue.',
    always: true,
  },
  {
    key: 'view_attachment',
    group: 'issues',
    label: 'View attachments',
    description:
      'Open an attachment of an issue or an initiative: an image, a PDF, a text file or a spreadsheet.',
    always: true,
  },
  {
    key: 'upload_chat_attachment',
    group: 'issues',
    label: 'Upload chat attachments',
    description: 'Store a file for the chat (base64 content), for an agent to read or import from.',
    always: true,
  },
  {
    key: 'read_chat_attachment',
    group: 'issues',
    label: 'Read chat attachments',
    description:
      'Read a file uploaded in the chat: its metadata and, for a spreadsheet or text file, its content.',
    always: true,
  },
  {
    key: 'list_initiatives',
    group: 'initiatives',
    label: 'List initiatives',
    description: 'View initiatives in the project.',
    always: true,
  },
  {
    key: 'get_initiative',
    group: 'initiatives',
    label: 'Read an initiative',
    description: 'View one initiative with its progress and health.',
    always: true,
  },
  {
    key: 'get_initiative_report',
    group: 'initiatives',
    label: 'Read an initiative report',
    description:
      'View how an initiative is going: done of scope by day with a forecast finish date, ' +
      'by person and label, with time in columns and logged time.',
    always: true,
  },
  {
    key: 'list_cycles',
    group: 'cycles',
    label: 'List cycles',
    description: 'View the cycles of the project with their progress.',
    always: true,
  },
  {
    key: 'get_cycle',
    group: 'cycles',
    label: 'Read a cycle',
    description: 'View one cycle with its dates and progress.',
    always: true,
  },
  {
    key: 'get_cycle_report',
    group: 'cycles',
    label: 'Read a cycle report',
    description:
      'View what a cycle planned, added, finished and moved on, by day, person and label, ' +
      'with time in columns, workload and logged time.',
    always: true,
  },
  {
    key: 'get_cycle_velocity',
    group: 'cycles',
    label: 'Read cycle velocity',
    description: 'View how much the last finished cycles planned and finished.',
    always: true,
  },
  {
    key: 'get_cycle_capacity',
    group: 'cycles',
    label: 'Read cycle capacity',
    description: 'View what a cycle holds against what the team and each person usually finish.',
    always: true,
  },
];

const CORE_ACTIONS = [...AGENT_ACTIONS, ...ALWAYS_ON_ACTIONS];
const CORE_KEYS = new Set(CORE_ACTIONS.map((t) => t.key));

let extraActions: ToolMeta[] = [];

// The actions an extension of the api adds to the catalog. Each call replaces the previous
// ones, and a key the core has throws.
export function setExtraActions(actions: ToolMeta[]): void {
  const taken = actions.find((action) => CORE_KEYS.has(action.key));
  if (taken) throw new Error(`The agent action ${taken.key} is the core's`);
  extraActions = actions;
}

// Every action of the catalog, the core's first.
export function allActions(): ToolMeta[] {
  return [...CORE_ACTIONS, ...extraActions];
}

// What every internal agent is granted without asking.
export function alwaysOnKeys(): string[] {
  return allActions()
    .filter((t) => t.always && !t.locked)
    .map((t) => t.key);
}

export function toolMeta(key: string): ToolMeta | undefined {
  return allActions().find((t) => t.key === key);
}

// The actions an agent has: the always-on ones and those it was given, with what they need.
export function grantedActions(enabledActions: unknown): Set<string> {
  const given = normalizeToolKeys(enabledActions);
  const needed = given.flatMap((key) => toolMeta(key)?.needs ?? []);
  return new Set([...alwaysOnKeys(), ...given, ...needed]);
}

// Keeps only keys that are grantable actions, so an agent never stores an unknown
// or non-grantable (always-on) tool key. A locked action is turned off, never on: it stays
// only among the `kept` keys, those the agent has.
export function normalizeToolKeys(keys: unknown, kept: string[] = []): string[] {
  if (!Array.isArray(keys)) return [];
  const grantable = new Set(
    allActions()
      .filter((t) => !t.always && (!t.locked || kept.includes(t.key)))
      .map((t) => t.key),
  );
  return [...new Set(keys.filter((k): k is string => typeof k === 'string' && grantable.has(k)))];
}
