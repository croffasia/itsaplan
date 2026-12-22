'use client';

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { JSONContent } from '@tiptap/core';
import { NodeSelection } from '@tiptap/pm/state';
import Placeholder from '@tiptap/extension-placeholder';
import { type Editor, EditorContent, useEditor } from '@tiptap/react';
import { documentExtensions, isSafeDocumentImageSource } from '@repo/editor';
import { useTranslations } from 'next-intl';
import { Markdown } from 'tiptap-markdown';
import EditorSelectionMenu from '@/components/common/editor/EditorSelectionMenu';
import { CodeBlock } from '@/components/common/editor/tiptap-code-block';
import EditorTableMenu from '@/components/common/editor/EditorTableMenu';
import EditorLinkPreview from '@/components/common/editor/EditorLinkPreview';
import EditorMentionCard from '@/components/common/editor/EditorMentionCard';
import { IssueRef } from '@/components/common/editor/issueRefDecorations';
import { refreshDecorations } from '@/components/common/editor/refreshDecorations';
import { useIssueRefs } from '@/context/issueRefs';
import { createLinkKeyboardHandlers } from '@/components/common/editor/linkKeyboardHandlers';
import { openLinkOnModifierClick } from '@/components/common/editor/modifierClickLink';
import { pasteMarkdown } from '@/components/common/editor/pasteMarkdown';
import { useDocumentAnchor } from '../hooks/useDocumentAnchor';
import { DocumentBlockId } from '../extensions/documentBlockId';
import { DocumentBlockNode } from '../extensions/documentBlockNode';
import { DocumentImageUpload, trackImageUpload } from '../extensions/documentImageUpload';
import { DocumentResizableImage } from '../extensions/documentResizableImage';
import { documentHtmlPreview, htmlAssetLink, isHtmlFile } from '../extensions/documentHtmlPreview';
import DocumentBlockMenu from './DocumentBlockMenu';
import DocumentEndLine from './DocumentEndLine';
import DocumentSelectionActions, { type DocumentSelection } from './DocumentSelectionActions';
import DocumentSelectionAlign from './DocumentSelectionAlign';
import { SlashCommand, type SlashItem } from '@/lib/tiptap-slash-command';
import { useDocumentActions } from '@/cloud';
import type { DocumentAction } from '@/utils/documentExtensions';
import { useDocumentActionDialog } from '../hooks/useDocumentActionDialog';
import { Mention, type MentionOptions } from '@/lib/tiptap-mention';
import { useMentionCandidates, useMentionNames } from '@/hooks/useMentionCandidates';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { useSession } from '@/lib/auth-client';

type EditorLabels = {
  placeholder: string;
  // Shown on the empty line the cursor is on, once the page has text.
  linePlaceholder?: string;
  uploadingImage?: string;
  codeBlockLabel: string;
  diagramLabel?: string;
  tableLabel: string;
  blocks?: {
    paragraph: string;
    headings: [string, string, string, string, string, string];
    bulletList: string;
    orderedList: string;
    taskList: string;
    quote: string;
    divider: string;
  };
  image?: { label: string; onPick: () => void };
};

type EditorValue = { markdown: string; json: JSONContent };

// Without `mentions` the mention node is still known, so a page that holds one parses,
// but typing "@" offers nobody.
export function documentEditorExtensions(
  labels: EditorLabels,
  mentions?: MentionOptions,
  slashItems?: () => SlashItem[],
) {
  return [
    ...documentExtensions({
      blockId: DocumentBlockId,
      codeBlock: CodeBlock,
      documentBlock: DocumentBlockNode,
      image: DocumentResizableImage,
      mention: mentions ? Mention.configure(mentions) : Mention,
    }),
    Placeholder.configure({
      placeholder: ({ editor, node }) => {
        if (node.type.name === 'heading')
          return labels.blocks?.headings[(node.attrs.level as number) - 1] ?? '';
        return editor.isEmpty ? labels.placeholder : (labels.linePlaceholder ?? '');
      },
    }),
    DocumentImageUpload.configure({ label: labels.uploadingImage ?? '' }),
    SlashCommand.configure({
      codeBlockLabel: labels.codeBlockLabel,
      diagramLabel: labels.diagramLabel,
      tableLabel: labels.tableLabel,
      blocks: labels.blocks,
      image: labels.image,
      extraItems: slashItems,
    }),
    Markdown.configure({ html: true, linkify: true, breaks: true }),
  ];
}

function slashItem(action: DocumentAction, run: (editor: Editor) => void): SlashItem {
  return {
    title: action.label,
    icon: action.icon,
    run: ({ editor, range }) => {
      editor.chain().focus().deleteRange(range).run();
      run(editor);
    },
  };
}

function editorValue(editor: Editor): EditorValue {
  return { markdown: editor.storage.markdown.getMarkdown(), json: editor.getJSON() };
}

export default function DocumentMarkdownEditor({
  spaceKey,
  documentId,
  onComment,
  defaultValue,
  defaultJson,
  editable,
  collaborative = false,
  placeholder,
  className,
  onReady,
  onChange,
  onBlur,
  onUploadImage,
}: {
  spaceKey?: string;
  documentId?: number;
  onComment?: (selection: DocumentSelection) => void;
  defaultValue: string;
  defaultJson: Record<string, unknown> | null;
  editable: boolean;
  collaborative?: boolean;
  placeholder: string;
  className?: string;
  onReady: (editor: Editor | null) => void;
  onChange: (value: EditorValue) => void;
  onBlur: (value: EditorValue) => void;
  onUploadImage?: UploadDocumentImage;
}) {
  const t = useTranslations('documents.toolbar');
  const router = useRouter();
  const issueRefs = useIssueRefs();
  const editorRef = useRef<Editor | null>(null);
  const dragFromPage = useRef(false);
  const imageInput = useRef<HTMLInputElement>(null);
  const linkKeyboardHandlers = useMemo(createLinkKeyboardHandlers, []);
  const editableRef = useRef(editable);
  editableRef.current = editable;
  // False while the document can be typed into but has no focus: the chip shows,
  // and swaps for the plain identifier only once editing actually starts.
  const focusedRef = useRef(false);
  const [focused, setFocused] = useState(false);
  const issueRefsRef = useRef(issueRefs);
  issueRefsRef.current = issueRefs;
  const ws = useWorkspaceSlug();
  const wsRef = useRef(ws);
  wsRef.current = ws;
  const openIssueRefRef = useRef(router.push);
  openIssueRefRef.current = (href: string) => router.push(href);
  const mentionCandidates = useMentionCandidates(
    spaceKey && documentId ? { spaceKey, on: 'document', documentId, place: 'text' } : null,
  );
  const mentionCandidatesRef = useRef(mentionCandidates);
  mentionCandidatesRef.current = mentionCandidates;
  const mentionNames = useMentionNames();
  const mentionNamesRef = useRef(mentionNames);
  mentionNamesRef.current = mentionNames;
  const { data: session } = useSession();
  const selfHandle = session?.user.username ?? '';
  const selfHandleRef = useRef(selfHandle);
  selfHandleRef.current = selfHandle;
  const actions = useDocumentActions(spaceKey && documentId ? { spaceKey, documentId } : null);
  const actionsRef = useRef(actions);
  actionsRef.current = actions;
  const actionDialog = useDocumentActionDialog();
  const runActionRef = useRef(actionDialog.run);
  runActionRef.current = actionDialog.run;

  const editor = useEditor({
    immediatelyRender: false,
    editable,
    extensions: documentEditorExtensions(
      {
        placeholder,
        linePlaceholder: t('linePlaceholder'),
        uploadingImage: t('uploadingImage'),
        codeBlockLabel: t('codeBlock'),
        diagramLabel: t('diagram'),
        tableLabel: t('table'),
        blocks: {
          paragraph: t('text'),
          headings: [
            t('heading1'),
            t('heading2'),
            t('heading3'),
            t('heading4'),
            t('heading5'),
            t('heading6'),
          ],
          bulletList: t('bulletList'),
          orderedList: t('numberedList'),
          taskList: t('todoList'),
          quote: t('quote'),
          divider: t('divider'),
        },
        // The editor is built once, often before the session takes input, so the item is
        // always there and the input it opens renders only while the page is editable.
        image: { label: t('image'), onPick: () => imageInput.current?.click() },
      },
      {
        items: () => mentionCandidatesRef.current,
        self: () => selfHandleRef.current,
        name: (handle) => mentionNamesRef.current.get(handle),
      },
      () =>
        actionsRef.current
          .filter((action) => action.places.includes('slash'))
          .map((action) => slashItem(action, (current) => runActionRef.current(action, current))),
    ).concat(
      IssueRef.configure({
        ws: () => wsRef.current,
        refs: () => issueRefsRef.current.refs,
        open: (href) => openIssueRefRef.current(href),
        rich: () => issueRefsRef.current.resolve && (!editableRef.current || !focusedRef.current),
      }),
    ),
    content: defaultJson ?? defaultValue,
    editorProps: {
      handleDOMEvents: linkKeyboardHandlers,
      // A plain click selects a linked image, as it does any image: the link extension
      // would open the link instead, and the image could not be resized or moved.
      handleClickOn(view, _pos, node, nodePos, event, direct) {
        if (!direct || !view.editable || event.metaKey || event.ctrlKey) return false;
        if (node.type.name !== 'image' || !node.attrs.href) return false;
        view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, nodePos)));
        return true;
      },
      handleClick(view, _pos, event) {
        return openLinkOnModifierClick(event, view);
      },
      attributes: {
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': t('editorLabel'),
        class: 'md-content flex-1 focus:outline-none selection:bg-primary/15',
      },
      handlePaste: (_view, event) => {
        const currentEditor = editorRef.current;
        if (!currentEditor || !editableRef.current) return false;
        const file = firstImageFile(event.clipboardData?.files);
        if (file && onUploadImage) {
          event.preventDefault();
          void uploadAndInsertAsset(
            currentEditor,
            file,
            onUploadImage,
            currentEditor.state.selection.from,
            () => editableRef.current,
          );
          return true;
        }
        return pasteMarkdown(currentEditor, event.clipboardData);
      },
      handleDrop: (view, event, _slice, moved) => {
        const fromPage = dragFromPage.current;
        dragFromPage.current = false;
        const files = Array.from(event.dataTransfer?.files ?? []);
        const file = firstImageFile(files) ?? files.find((item) => isHtmlFile(item.name));
        const currentEditor = editorRef.current;
        if (moved || fromPage || !file || !onUploadImage || !currentEditor || !editableRef.current)
          return false;
        const dropPoint = view.posAtCoords({ left: event.clientX, top: event.clientY });
        if (!dropPoint) return false;
        event.preventDefault();
        void uploadAndInsertAsset(currentEditor, file, onUploadImage, dropPoint.pos, () =>
          Boolean(editableRef.current),
        );
        return true;
      },
    },
    onCreate: ({ editor: currentEditor }) => {
      editorRef.current = currentEditor;
    },
    onUpdate: ({ editor: currentEditor }) => {
      if (!collaborative) onChange(editorValue(currentEditor));
    },
    onFocus: () => {
      focusedRef.current = true;
      setFocused(true);
    },
    onBlur: ({ editor: currentEditor }) => {
      focusedRef.current = false;
      setFocused(false);
      onBlur(editorValue(currentEditor));
    },
    onDestroy: () => {
      editorRef.current = null;
    },
  });

  useDocumentAnchor(editor);

  useEffect(() => {
    if (!editor || !documentId) return;
    const plugin = documentHtmlPreview(editor, documentId);
    editor.registerPlugin(plugin);
    return () => {
      if (!editor.isDestroyed) editor.unregisterPlugin(plugin.spec.key!);
    };
  }, [editor, documentId]);

  // Chrome adds a dragged <img> to the drop as a file. A drag that starts in the page,
  // such as an Option-drag copy, copies the content itself instead of uploading the image.
  // A drop on the page clears the flag in handleDrop, a drag that ends elsewhere here.
  useEffect(() => {
    const dom = editor?.view.dom;
    if (!dom) return;
    const start = () => {
      dragFromPage.current = true;
    };
    const end = () => {
      dragFromPage.current = false;
    };
    dom.addEventListener('dragstart', start);
    dom.addEventListener('dragend', end);
    return () => {
      dom.removeEventListener('dragstart', start);
      dom.removeEventListener('dragend', end);
    };
  }, [editor]);

  useEffect(() => {
    editorRef.current = editor;
    onReady(editor);
    return () => onReady(null);
  }, [editor, onReady]);

  const issueRefList = issueRefs.refs.join(',');
  useEffect(() => {
    const frame = requestAnimationFrame(() => refreshDecorations(editor));
    return () => cancelAnimationFrame(frame);
  }, [editor, issueRefList, issueRefs.resolve, selfHandle, editable, focused]);

  useLayoutEffect(() => {
    syncDocumentEditorEditable(editor, editable);
  }, [editable, editor]);

  if (!editor) return null;

  return (
    <div className={`document-prose group/doc relative ${className ?? ''}`} data-document-editor="">
      {editable && <DocumentBlockMenu editor={editor} />}
      {editable && (
        <EditorSelectionMenu editor={editor}>
          <DocumentSelectionAlign editor={editor} />
          {spaceKey && documentId && onComment && (
            <DocumentSelectionActions
              editor={editor}
              spaceKey={spaceKey}
              documentId={documentId}
              actions={actions.filter((action) => action.places.includes('selection'))}
              onAction={(action) => actionDialog.run(action, editor)}
              onComment={onComment}
            />
          )}
        </EditorSelectionMenu>
      )}
      {editable && <EditorTableMenu editor={editor} />}
      <EditorContent editor={editor} className="flex min-h-full flex-col" />
      {editable && <DocumentEndLine editor={editor} />}
      <EditorMentionCard editor={editor} />
      <EditorLinkPreview
        editor={editor}
        source={defaultJson ? '' : defaultValue}
        editLink={editable}
      />
      {editable && onUploadImage && (
        <input
          ref={imageInput}
          className="sr-only"
          type="file"
          accept="image/*"
          tabIndex={-1}
          aria-label={t('uploadImage')}
          onChange={(event) => {
            const file = firstImageFile(event.target.files);
            event.currentTarget.value = '';
            if (file)
              void uploadAndInsertAsset(editor, file, onUploadImage, editor.state.selection.from);
          }}
        />
      )}
      {actionDialog.dialog}
    </div>
  );
}

export function syncDocumentEditorEditable(editor: Editor | null, editable: boolean) {
  // Without the second argument setEditable emits an update, which the editor
  // reports as an edit: the draft turns dirty and autosave writes a new version of
  // a document nobody typed in.
  if (editor && editor.isEditable !== editable) editor.setEditable(editable, false);
}

export function insertDocumentImage(
  editor: Editor | null,
  editable: boolean,
  src: string,
  alt?: string,
): boolean {
  const normalizedSource = safeDocumentImageSource(src);
  if (!normalizedSource || !editable || !editor || editor.isDestroyed || !editor.isEditable) {
    return false;
  }
  return editor.chain().focus().setImage({ src: normalizedSource, alt }).run();
}

export function safeDocumentImageSource(source: string): string | null {
  const normalized = source.trim();
  return isSafeDocumentImageSource(normalized) ? normalized : null;
}

export function firstImageFile(files: ArrayLike<File> | null | undefined): File | null {
  return Array.from(files ?? []).find((file) => file.type.startsWith('image/')) ?? null;
}

export type UploadDocumentImage = (file: File) => Promise<{ url: string; filename: string }>;

export async function uploadAndInsertAsset(
  editor: Editor,
  file: File,
  upload: UploadDocumentImage,
  position: number,
  isEditable: () => boolean = () => editor.isEditable,
): Promise<boolean> {
  const html = isHtmlFile(file.name);
  const settle = trackImageUpload(editor, position, html ? file.name : undefined);
  try {
    const asset = await upload(file);
    const tracked = settle();
    if (editor.isDestroyed || !editor.isEditable || !isEditable()) return false;
    const source = safeDocumentImageSource(asset.url);
    if (!source) return false;
    const target = tracked ?? position;
    const safePosition = Math.max(0, Math.min(target, editor.state.doc.content.size));
    if (html)
      return editor.chain().focus().insertContentAt(safePosition, htmlAssetLink(asset)).run();
    return editor
      .chain()
      .focus()
      .insertContentAt(safePosition, {
        type: 'image',
        attrs: { src: source, alt: asset.filename },
      })
      .run();
  } catch {
    settle();
    return false;
  }
}
