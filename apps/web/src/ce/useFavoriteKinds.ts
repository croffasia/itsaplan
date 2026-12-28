'use client';

import type { FavoriteKinds } from '@/utils/favorites';

// A self-hosted instance has only the core's kinds of favorite. The hosted build returns the
// kinds it adds, by name: how each is drawn, opened and removed.
export default function useFavoriteKinds(): FavoriteKinds {
  return {};
}
