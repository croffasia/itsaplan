import { createContext } from 'react';

// The field the pills inside stand for, where no name is shown beside them: a pill
// that shows a value names its field on hover. The name reaches the pill through
// context because the tooltip has to wrap the pill's button alone. Around a whole row
// it would also get the focus and pointer events React bubbles up from the row's
// popover, and open over the popover.
export const PillNameContext = createContext<string | null>(null);
