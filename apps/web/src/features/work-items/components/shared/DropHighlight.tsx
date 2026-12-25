// The fill over a row while the drop goes to its section as a whole. It lies on top because
// a row's own parts, as the timeline's label, are opaque. Its parent must be `relative`.
export function DropHighlight() {
  return <div aria-hidden className="pointer-events-none absolute inset-0 z-20 bg-foreground/7" />;
}
