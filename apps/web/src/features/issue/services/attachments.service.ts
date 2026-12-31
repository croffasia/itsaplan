// Issue attachment reads and writes, wrapping lib/api/endpoints/attachments.

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  type Attachment,
  listAttachments,
  uploadAttachment,
  replaceAttachment,
  deleteAttachment,
} from '@/lib/api/endpoints/attachments';
import { qk } from '@/services/queryKeys';
import { useMediaVersions } from '@/context/mediaVersions';

// With `enabled` false it only reads what another reader loaded, and follows its updates.
export function useAttachmentsQuery(id: number, enabled = true) {
  return useQuery({ queryKey: qk.attachments(id), queryFn: () => listAttachments(id), enabled });
}

export function useUploadAttachment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      issueId,
      file,
      internal,
    }: {
      issueId: number;
      file: File;
      internal?: boolean;
    }): Promise<Attachment> => uploadAttachment(issueId, file, internal),
    onSuccess: (_data, { issueId }) =>
      void qc.invalidateQueries({ queryKey: qk.attachments(issueId) }),
  });
}

// On the hook, not on a call: the image editor that saves closes before the upload ends.
export function useReplaceAttachment(issueId: number) {
  const qc = useQueryClient();
  const { markReplaced } = useMediaVersions();
  return useMutation({
    mutationFn: ({ publicId, file }: { publicId: string; file: File }): Promise<Attachment> =>
      replaceAttachment(publicId, file),
    onSuccess: (attachment) => {
      markReplaced(attachment.url);
      void qc.invalidateQueries({ queryKey: qk.attachments(issueId) });
    },
  });
}

export function useDeleteAttachment(issueId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (publicId: string) => deleteAttachment(publicId),
    // Deleting also strips the attachment's embeds from the description and
    // markdown field values, so refetch the issue alongside the panel list.
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.attachments(issueId) });
      void qc.invalidateQueries({ queryKey: qk.issue(issueId) });
      void qc.invalidateQueries({ queryKey: qk.anyTrash });
    },
  });
}
