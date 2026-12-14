import { useEffect, useState, useSyncExternalStore } from 'react';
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

type MermaidDiagram = { svg: string | null; error: string | null };

const NONE: MermaidDiagram = { svg: null, error: null };

// The diagram drawn from Mermaid source in the page's colors, drawn again when they change.
// After an error the last diagram that drew stays, with the error beside it.
export function useMermaidDiagram(source: string): MermaidDiagram {
  const theme = useSyncExternalStore(subscribeToTheme, themeSnapshot, () => '');
  const [diagram, setDiagram] = useState(NONE);
  const empty = source.trim() === '';

  useEffect(() => {
    if (empty) return;
    let current = true;
    const timer = setTimeout(() => {
      renderMermaid(source, mermaidTheme()).then(
        (svg) => {
          if (current) setDiagram({ svg, error: null });
        },
        (error: unknown) => {
          if (!current) return;
          const message = error instanceof Error ? error.message : String(error);
          setDiagram((last) => ({ svg: last.svg, error: message }));
        },
      );
    }, DRAW_DELAY_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [source, theme, empty]);

  return empty ? NONE : diagram;
}
