import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { renderMermaid } from '@/lib/mermaid';
import { mermaidTheme } from './mermaidTheme';

// Waits for a pause in typing, so the diagram is not redrawn on every key.
const DRAW_DELAY_MS = 300;

// The attributes of <html> that pick the page colors: the dark class, the palette, and the
// custom palette's own colors in the style attribute.
const THEME_ATTRIBUTES = ['class', 'data-palette', 'style'];

function subscribeToTheme(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributeFilter: THEME_ATTRIBUTES });
  return () => observer.disconnect();
}

const themeSnapshot = () =>
  THEME_ATTRIBUTES.map((name) => document.documentElement.getAttribute(name)).join('|');

// Diagrams already drawn, by page colors and source, so a block that opens again shows its
// diagram on the first paint. The oldest one is dropped past the limit.
const drawn = new Map<string, string>();
const DRAWN_LIMIT = 50;

function remember(key: string, svg: string) {
  drawn.delete(key);
  drawn.set(key, svg);
  const oldest = drawn.keys().next().value;
  if (drawn.size > DRAWN_LIMIT && oldest !== undefined) drawn.delete(oldest);
}

type MermaidDiagram = { svg: string | null; error: string | null };

const NONE: MermaidDiagram = { svg: null, error: null };

// The diagram drawn from Mermaid source in the page's colors, drawn again when they change.
// After an error the last diagram that drew stays, with the error beside it.
export function useMermaidDiagram(source: string): MermaidDiagram {
  const theme = useSyncExternalStore(subscribeToTheme, themeSnapshot, () => '');
  const [diagram, setDiagram] = useState<MermaidDiagram>(() => {
    const svg = drawn.get(`${theme}\n${source}`);
    return svg ? { svg, error: null } : NONE;
  });
  const started = useRef(false);
  const empty = source.trim() === '';

  useEffect(() => {
    if (empty) return;
    let current = true;
    const key = `${theme}\n${source}`;
    const known = drawn.get(key);
    // The first drawing and one already made show at once.
    const delay = known || !started.current ? 0 : DRAW_DELAY_MS;
    const timer = setTimeout(() => {
      started.current = true;
      if (known) {
        setDiagram((last) =>
          last.svg === known && !last.error ? last : { svg: known, error: null },
        );
        return;
      }
      renderMermaid(source, mermaidTheme()).then(
        (svg) => {
          remember(key, svg);
          if (current) setDiagram({ svg, error: null });
        },
        (error: unknown) => {
          if (!current) return;
          const message = error instanceof Error ? error.message : String(error);
          setDiagram((last) => ({ svg: last.svg, error: message }));
        },
      );
    }, delay);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [source, theme, empty]);

  return empty ? NONE : diagram;
}
