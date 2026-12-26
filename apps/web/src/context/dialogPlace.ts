import { createContext, useContext } from 'react';
import type { DialogPlace } from '@/utils/dialogPlace';

// Set around the pages of a project or a team, so every dialog opened there names it. It reaches
// a dialog through its portal, and a dialog opened from the sidebar or the account finds none.
const DialogPlaceContext = createContext<DialogPlace | null>(null);

export const DialogPlaceProvider = DialogPlaceContext.Provider;

export const useDialogPlace = () => useContext(DialogPlaceContext);
