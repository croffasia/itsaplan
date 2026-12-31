import { useRef } from 'react';
import { Paperclip } from 'lucide-react';
import { useStorageSettingsQuery } from '@/services/storage.service';
import { attachmentAccept, attachmentLimitHint } from '@/utils/uploadLimits';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useTranslations } from 'next-intl';

// Opens the file picker for an issue's files: the files of an issue being created,
// or the files a comment embeds.
export default function IssueAttachButton({
  onPick,
  size = 'icon',
}: {
  onPick: (files: FileList | null) => void;
  size?: 'icon' | 'icon-sm';
}) {
  const t = useTranslations('issue.attachments');
  const tUpload = useTranslations('common.uploadLimits');
  const limits = useStorageSettingsQuery().data;
  const fileInput = useRef<HTMLInputElement>(null);

  return (
    <>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant="ghost"
            size={size}
            className="text-muted-foreground hover:text-foreground"
            aria-label={t('attachFiles')}
            onClick={() => fileInput.current?.click()}
          >
            <Paperclip />
          </Button>
        </TooltipTrigger>
        <TooltipContent className="max-w-xs">
          {t('attachFiles')}
          {limits && `. ${attachmentLimitHint(limits, tUpload)}`}
        </TooltipContent>
      </Tooltip>
      <input
        ref={fileInput}
        type="file"
        multiple
        accept={attachmentAccept(limits)}
        className="hidden"
        onChange={(e) => {
          onPick(e.target.files);
          e.target.value = '';
        }}
      />
    </>
  );
}
