import { DocumentBlock } from '@repo/editor';
import { ReactNodeViewRenderer } from '@tiptap/react';
import DocumentBlockView from '../components/DocumentBlockView';

export const DocumentBlockNode = DocumentBlock.extend({
  addNodeView() {
    return ReactNodeViewRenderer(DocumentBlockView);
  },
});
