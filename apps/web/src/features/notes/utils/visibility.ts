import type { NoteBoardVisibility } from '@/lib/api/endpoints/noteBoards';

// A new board is public or private; access is granted to picked members later,
// on the board itself.
export type NewBoardVisibility = Exclude<NoteBoardVisibility, 'restricted'>;
