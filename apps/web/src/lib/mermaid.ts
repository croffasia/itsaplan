import type { MermaidConfig } from 'mermaid';

// The colors and font a diagram is drawn in. The font is also what Mermaid measures labels
// with, so it is set for layout as well as for the theme.
export type MermaidTheme = Pick<MermaidConfig, 'fontFamily' | 'fontSize' | 'themeVariables'>;

let renders = 0;

// Draws Mermaid source as SVG markup in the `base` theme, the only one Mermaid lets a page
// recolor. The package is loaded with the first diagram, so a page without one does not
// download it. A syntax error rejects with Mermaid's message.
export async function renderMermaid(source: string, theme: MermaidTheme): Promise<string> {
  const { default: mermaid } = await import('mermaid');
  mermaid.initialize({
    startOnLoad: false,
    // The source is written by users and the diagram is shown to others, public pages
    // included: strict escapes the labels, turns off click handlers and sanitizes the SVG.
    securityLevel: 'strict',
    suppressErrorRendering: true,
    theme: 'base',
    ...theme,
  });
  renders += 1;
  const { svg } = await mermaid.render(`mermaid-${renders}`, source);
  return svg;
}
