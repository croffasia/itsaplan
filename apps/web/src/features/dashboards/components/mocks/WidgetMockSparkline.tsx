const BAR = 4;
const GAP = 1;
const HEIGHT = 16;

// Weekly counts as small bars, as the reports draw them beside a total.
export default function WidgetMockSparkline({ counts }: { counts: number[] }) {
  const most = Math.max(1, ...counts);
  return (
    <svg
      width={counts.length * (BAR + GAP)}
      height={HEIGHT}
      className="shrink-0 text-muted-foreground/60"
    >
      {counts.map((count, i) => {
        const height = Math.max(2, (count / most) * HEIGHT);
        return (
          <rect
            key={i}
            x={i * (BAR + GAP)}
            y={HEIGHT - height}
            width={BAR}
            height={height}
            rx={1}
            fill="currentColor"
          />
        );
      })}
    </svg>
  );
}
