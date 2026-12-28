import { createContext } from 'react';

// The projects, by ref, whose work items the viewer cannot read. A run or an answer of an agent can
// still name one of their issues, and shows it as text instead of a link.
export const ClosedWorkItemsCtx = createContext<readonly string[]>([]);
