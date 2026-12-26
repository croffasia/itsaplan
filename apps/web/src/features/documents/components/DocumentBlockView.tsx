import { NodeViewWrapper, type NodeViewProps } from '@tiptap/react';
import { useTranslations } from 'next-intl';
import { htmlBlockKind } from '../extensions/documentHtmlPreview';
import DocumentHtmlBlock from './DocumentHtmlBlock';
import { useDocumentBlockViews } from '@/cloud';

// The edition that added a block's kind draws it. Where none does, the page keeps the block and
// says it cannot be shown.
export default function DocumentBlockView(props: NodeViewProps) {
  const t = useTranslations('documents');
  const views = useDocumentBlockViews();
  const kind = String(props.node.attrs.kind);
  // The kind comes from the page, so a name such as "constructor" must not reach Object's own keys.
  const View = Object.hasOwn(views, kind) ? views[kind] : undefined;

  return (
    <NodeViewWrapper contentEditable={false} className="my-2">
      {kind === htmlBlockKind ? (
        <DocumentHtmlBlock assetId={String(props.node.attrs.ref)} />
      ) : View ? (
        <View {...props} />
      ) : (
        <p className="rounded-md bg-muted px-3 py-2 text-sm text-muted-foreground">
          {t('blockUnavailable')}
        </p>
      )}
    </NodeViewWrapper>
  );
}
