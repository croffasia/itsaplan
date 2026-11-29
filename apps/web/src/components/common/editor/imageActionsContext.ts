import { createContext } from 'react';

// What an editor offers on the image it shows by `src`: opening it in a viewer and, for
// a reader who may change it, editing it. Null for an image it offers nothing on. Set by
// MarkdownEditor's imageActions; read by its image node view.
export type ImageActions = (src: string) => { view: () => void; edit?: () => void } | null;

export const ImageActionsContext = createContext<ImageActions | null>(null);
