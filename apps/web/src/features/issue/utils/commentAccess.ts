import type { Permissions } from '@/lib/api/endpoints/roles';

// Older servers allow commenting with issue edit access and have no internal comments.
export function commentAccess(permissions: Permissions) {
  const { work_items: issues, issue_comments: comments, internal_comments: internal } = permissions;
  const readInternal = issues.read && internal?.read === true;
  return {
    comment: issues.read && (comments ? comments.create : issues.edit),
    attach: issues.edit,
    readInternal,
    writeInternal: readInternal && internal.create,
  };
}
