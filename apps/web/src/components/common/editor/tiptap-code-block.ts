import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight';
import { DOMSerializer } from '@tiptap/pm/model';
import { ReactNodeViewRenderer } from '@tiptap/react';
import { common, createLowlight } from 'lowlight';
import EditorMermaidBlock from './EditorMermaidBlock';

// Shared by every editor instance. A block with no language is detected by
// highlightAuto, so there is no language picker.
const lowlight = createLowlight(common);

// A code block with syntax colours. A ```mermaid block is drawn as its diagram; any other block
// keeps the schema's own <pre>. A change of language redraws the block, so it moves between the two.
export const CodeBlock = CodeBlockLowlight.extend({
  addNodeView() {
    const diagram = ReactNodeViewRenderer(EditorMermaidBlock, {
      contentDOMElementTag: 'code',
      // The block id and its anchor, which the schema's <pre> would carry.
      attrs: ({ HTMLAttributes }) => HTMLAttributes,
      // Only events in the code are ProseMirror's. A press on the diagram selects the block
      // (EditorMermaidBlock) and puts no cursor in the code the diagram hides.
      stopEvent: ({ event }) =>
        event.target instanceof Element && !event.target.closest('[data-node-view-content]'),
      update: ({ oldNode, newNode, updateProps }) => {
        if (!newNode.sameMarkup(oldNode)) return false;
        updateProps();
        return true;
      },
    });
    return (props) => {
      const { node } = props;
      if (node.attrs.language === 'mermaid') return diagram(props);
      return DOMSerializer.renderSpec(document, node.type.spec.toDOM!(node));
    };
  },
}).configure({ lowlight, HTMLAttributes: { spellcheck: 'false' } });
