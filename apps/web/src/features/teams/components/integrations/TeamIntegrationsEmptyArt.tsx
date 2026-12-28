import { KeyRound, Plug, Sparkles, Wrench } from 'lucide-react';
import EmptyArtIcon from '@/components/common/EmptyArtIcon';

// A key, and the model and the tool it opens to agents.
export default function TeamIntegrationsEmptyArt() {
  return (
    <>
      <path
        className="fill-none stroke-muted-foreground/60"
        d="M48 44H78M114 44H124A6 6 0 0 0 130 38V30A6 6 0 0 1 136 24H142M124 44A6 6 0 0 1 130 50V58A6 6 0 0 0 136 64H142"
      />
      <g className="fill-card stroke-muted-foreground/40">
        <circle cx="34" cy="44" r="13.5" />
        <rect x="142.5" y="11.5" width="33" height="25" rx="7" />
        <rect x="142.5" y="51.5" width="33" height="25" rx="7" />
      </g>
      <rect className="fill-primary" x="78" y="26" width="36" height="36" rx="9" />
      <EmptyArtIcon icon={KeyRound} cx={34} cy={44} />
      <EmptyArtIcon icon={Plug} cx={96} cy={44} size={18} className="text-primary-foreground" />
      <EmptyArtIcon icon={Sparkles} cx={159} cy={24} />
      <EmptyArtIcon icon={Wrench} cx={159} cy={64} />
    </>
  );
}
