import type { ReactNode } from 'react';

// The <b> tag of a message: the name of the object a dialog acts on, set apart from the sentence.
export const emphasis = {
  b: (chunks: ReactNode) => <bdi className="font-medium text-foreground">{chunks}</bdi>,
};
