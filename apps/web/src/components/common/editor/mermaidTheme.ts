import type { MermaidTheme } from '@/lib/mermaid';

// Labels are set in the interface font at the size of its body text.
const FONT_SIZE = 14;

type TokenColor = (token: string, share?: number) => string;

// A token as #rrggbb, the only color form Mermaid's theme reads. It is painted over the page
// background, so a translucent token comes out as it shows on the page, and `share` below 1 gives
// a tint of it. Null where the browser has no 2D canvas.
function tokenColors(): TokenColor | null {
  const style = getComputedStyle(document.documentElement);
  const context = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  if (!context) return null;
  const value = (token: string) => style.getPropertyValue(`--${token}`).trim();
  const page = value('background');
  return (token, share = 1) => {
    context.globalAlpha = 1;
    context.fillStyle = page;
    context.fillRect(0, 0, 1, 1);
    context.globalAlpha = share;
    context.fillStyle = value(token);
    context.fillRect(0, 0, 1, 1);
    const [r, g, b] = context.getImageData(0, 0, 1, 1).data;
    return `#${[r, g, b].map((channel) => channel.toString(16).padStart(2, '0')).join('')}`;
  };
}

// Categorical colors come from the palette's chart colors, repeated where Mermaid asks for more.
function series(prefix: string, first: number, count: number, colorAt: (index: number) => string) {
  return Object.fromEntries(
    Array.from({ length: count }, (_, i) => [`${prefix}${first + i}`, colorAt(i % 5)]),
  );
}

// Mermaid's `base` theme drawn from the page's color tokens, so a diagram follows the light or
// dark theme and the palette on screen. Mermaid derives most colors from a few of these; the
// rest are set here because Mermaid's own values are fixed hues, or white, that a dark page or a
// colored palette does not share.
export function mermaidTheme(): MermaidTheme {
  const fontFamily = getComputedStyle(document.body).fontFamily;
  const font = { fontFamily, fontSize: FONT_SIZE };
  const color = tokenColors();
  if (!color) return { ...font, themeVariables: { fontFamily, fontSize: `${FONT_SIZE}px` } };
  const dark = document.documentElement.classList.contains('dark');
  const page = color('background');
  const text = color('foreground');
  const quiet = color('muted-foreground');
  const surface = color('card');
  const muted = color('muted');
  const line = color('input');
  const danger = color('destructive');
  const chart = (i: number) => color(`chart-${i + 1}`);
  const tint = (i: number) => color(`chart-${i + 1}`, dark ? 0.3 : 0.18);

  const themeVariables = {
    darkMode: dark,
    background: page,
    fontFamily,
    fontSize: `${FONT_SIZE}px`,
    // Nodes, actors and boxes: a card with the input border, as the interface draws them.
    primaryColor: surface,
    primaryTextColor: text,
    primaryBorderColor: line,
    secondaryColor: muted,
    secondaryTextColor: text,
    secondaryBorderColor: line,
    tertiaryColor: page,
    tertiaryTextColor: text,
    tertiaryBorderColor: line,
    nodeBorder: line,
    clusterBkg: muted,
    clusterBorder: line,
    edgeLabelBackground: muted,
    lineColor: quiet,
    arrowheadColor: quiet,
    textColor: text,
    titleColor: text,
    noteBkgColor: muted,
    noteTextColor: text,
    noteBorderColor: line,
    activationBkgColor: muted,
    activationBorderColor: line,
    sequenceNumberColor: page,
    attributeBackgroundColorOdd: surface,
    attributeBackgroundColorEven: muted,
    dropShadow: 'none',
    // Pie slices, git branches, chart series: the chart colors. Sections of a mindmap, timeline
    // or journey are filled, so they take a tint that keeps the text readable.
    ...series('pie', 1, 12, chart),
    pieStrokeColor: page,
    pieOuterStrokeColor: line,
    pieTitleTextColor: text,
    pieSectionTextColor: text,
    pieLegendTextColor: text,
    pieTitleTextSize: '16px',
    pieSectionTextSize: `${FONT_SIZE}px`,
    pieLegendTextSize: `${FONT_SIZE}px`,
    ...series('git', 0, 8, chart),
    branchLabelColor: page,
    ...series('cScale', 0, 12, tint),
    ...series('fillType', 0, 8, tint),
    xyChart: { plotColorPalette: [0, 1, 2, 3, 4].map(chart).join(',') },
    // Gantt: tasks in the first chart color, critical ones and today in the destructive color.
    taskBkgColor: tint(0),
    taskBorderColor: chart(0),
    activeTaskBkgColor: color('chart-1', dark ? 0.45 : 0.32),
    activeTaskBorderColor: chart(0),
    doneTaskBkgColor: muted,
    doneTaskBorderColor: line,
    critBkgColor: color('destructive', dark ? 0.3 : 0.18),
    critBorderColor: danger,
    todayLineColor: danger,
    taskTextColor: text,
    taskTextLightColor: text,
    taskTextDarkColor: text,
    taskTextOutsideColor: text,
    gridColor: line,
    sectionBkgColor: muted,
    sectionBkgColor2: muted,
    altSectionBkgColor: page,
    excludeBkgColor: muted,
  };
  return { ...font, themeVariables };
}
