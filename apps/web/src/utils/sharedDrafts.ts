// The cache public/sw.js keeps shares from the phone in until the issue form takes them.
export const SHARED_DRAFTS_CACHE = 'itsaplan-share-target-v1';

export async function clearSharedDrafts() {
  try {
    await window.caches?.delete(SHARED_DRAFTS_CACHE);
  } catch {
    // Storage disabled: there is nothing stored to clear.
  }
}
