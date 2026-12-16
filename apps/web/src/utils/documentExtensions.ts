import type { ComponentType } from 'react';
import type { Editor, NodeViewProps } from '@tiptap/react';
import type { LucideIcon } from 'lucide-react';

// What an edition adds to Docs (`@/cloud`): places in the rail, actions on a page and the blocks
// of its own a page holds.

// Docs of one project, or Docs under the workspace's Home.
export type DocumentScope = { kind: 'project'; projectKey: string } | { kind: 'workspace' };

// A row of the rail, under Home at the top or at its foot, that opens `Component` at docs/-/<slug>.
// A link straight to one waits while `pending`, rather than call the place unknown.
export interface DocumentPlace {
  slug: string;
  label: string;
  icon: LucideIcon;
  position: 'top' | 'bottom';
  Component: ComponentType;
}

export interface DocumentPlaces {
  places: DocumentPlace[];
  pending: boolean;
}

// Where an action shows: the page's menu, the menu of selected text, the "/" menu, or the page
// while it is empty and open for editing. `run` and `Dialog` get the page's editor, null until it
// is ready.
export type DocumentActionPlace = 'page' | 'selection' | 'slash' | 'empty';

export interface DocumentActionDialogProps {
  editor: Editor | null;
  onClose: () => void;
}

// An action either runs at once or, with `Dialog`, opens it over the page, where it stays after
// the menu the action was picked from closes.
export type DocumentAction = {
  key: string;
  label: string;
  icon: LucideIcon;
  places: DocumentActionPlace[];
} & (
  | { run: (editor: Editor | null) => void; Dialog?: never }
  | { Dialog: ComponentType<DocumentActionDialogProps>; run?: never }
);

// `spaceKey` names the page's Docs: a project's ref, `team:<id>` or `workspace:<id>`.
export interface DocumentActionContext {
  spaceKey: string;
  documentId: number;
}

// The component that draws a `documentBlock` node of each kind, by kind.
export type DocumentBlockViews = Record<string, ComponentType<NodeViewProps>>;
