import { DOCUMENT_COVER_GRADIENTS } from '@repo/editor';
import { useTranslations } from 'next-intl';
import { coverGradient } from '../../utils/documentCover';

export default function DocumentCoverGallery({
  cover,
  onPick,
}: {
  cover: string | null;
  onPick: (cover: string) => void;
}) {
  const t = useTranslations('documents');

  return (
    <div className="grid grid-cols-4 gap-1.5 p-1">
      {DOCUMENT_COVER_GRADIENTS.map((gradient, index) => (
        <button
          key={gradient}
          type="button"
          className="h-12 rounded-md outline-offset-1 hover:outline-2 hover:outline-ring focus-visible:outline-2 focus-visible:outline-ring aria-pressed:outline-2 aria-pressed:outline-primary"
          style={{ backgroundImage: coverGradient(gradient) }}
          aria-label={t('coverGradient', { number: index + 1 })}
          aria-pressed={cover === gradient}
          onClick={() => onPick(gradient)}
        />
      ))}
    </div>
  );
}
