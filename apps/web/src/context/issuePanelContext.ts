import { createContext } from 'react';

// How the issue side panel opens another issue in place, set over the panel. Without it an
// issue link opens the issue's page.
export const IssuePanelOpenerCtx = createContext<((issueId: number) => void) | null>(null);
