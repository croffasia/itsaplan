import { createContext } from 'react';

// Where the shown layout puts the order it lists its issues in, so the issue side panel
// can step to the next and previous one. The Shell sets it.
export const IssueOrderCtx = createContext<((ids: readonly number[]) => void) | null>(null);
