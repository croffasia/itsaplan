'use client';

import { createContext, useContext } from 'react';

// The settings of the widget a body is in, as its frame offers them in edit mode: `open` opens
// them, and `fresh` is true for a widget just added until they are first opened, so a body can
// open them, or the text widget its editor, at once. Null outside edit mode.
export interface WidgetSettingsOpener {
  open: () => void;
  fresh: boolean;
}

export const WidgetSettingsContext = createContext<WidgetSettingsOpener | null>(null);

export const useWidgetSettings = () => useContext(WidgetSettingsContext);
