import { useRef, useState, type PointerEvent } from 'react';

// Dragging a cover image up or down. `position` is the unsaved one while repositioning.
export function useCoverReposition(saved: number) {
  const imageRef = useRef<HTMLImageElement>(null);
  const [draft, setDraft] = useState<number | null>(null);
  const drag = useRef<{ y: number; from: number; overflow: number } | null>(null);

  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    const image = imageRef.current;
    if (draft === null || !image?.naturalWidth || event.button !== 0) return;
    const { width, height } = image.getBoundingClientRect();
    const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
    // The height of the image that object-fit: cover crops away.
    const overflow = image.naturalHeight * scale - height;
    if (overflow < 1) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { y: event.clientY, from: draft, overflow };
  };

  const onPointerMove = (event: PointerEvent<HTMLElement>) => {
    const current = drag.current;
    if (!current) return;
    const next = current.from - ((event.clientY - current.y) / current.overflow) * 100;
    setDraft(Math.min(100, Math.max(0, next)));
  };

  const release = () => {
    drag.current = null;
  };

  return {
    imageRef,
    repositioning: draft !== null,
    position: draft ?? saved,
    start: () => setDraft(saved),
    stop: () => {
      release();
      setDraft(null);
    },
    handlers: { onPointerDown, onPointerMove, onPointerUp: release, onPointerCancel: release },
  };
}
