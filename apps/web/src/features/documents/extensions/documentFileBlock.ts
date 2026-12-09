import { DocumentFile } from '@repo/editor';
import { ReactNodeViewRenderer } from '@tiptap/react';
import DocumentFileBlock from '../components/DocumentFileBlock';

// The editor keeps out of a file's controls and of its player or PDF viewer, so they
// scroll, play and click as they do outside a page. The rest of the block selects
// and drags it.
export const DocumentFileView = DocumentFile.extend({
  addNodeView() {
    return ReactNodeViewRenderer(DocumentFileBlock, {
      stopEvent: ({ event }) =>
        event.target instanceof Element &&
        event.target.closest('[data-file-control], button, a, audio, video') !== null,
    });
  },
});
