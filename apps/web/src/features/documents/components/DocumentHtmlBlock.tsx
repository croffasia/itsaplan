import { useContext } from 'react';
import { useTranslations } from 'next-intl';
import { HtmlPreview } from '@/components/common/attachments/HtmlPreview';
import { isHtmlAttachment } from '@/utils/uploadLimits';
import { DocumentAssetPage } from '../extensions/documentHtmlPreview';
import { useDocumentAssetsQuery } from '../services/documents.service';

export default function DocumentHtmlBlock({ assetId }: { assetId: string }) {
  const page = useContext(DocumentAssetPage);
  const t = useTranslations();
  const assets = useDocumentAssetsQuery(page?.spaceKey ?? null, page?.documentId ?? null);
  if (assets.isLoading) return <p>{t('common.loading')}</p>;
  const asset = assets.data?.find((item) => item.id === assetId);
  if (!asset || !isHtmlAttachment(asset)) return <p>{t('documents.blockUnavailable')}</p>;
  return <HtmlPreview key={asset.id} url={asset.url} filename={asset.filename} />;
}
