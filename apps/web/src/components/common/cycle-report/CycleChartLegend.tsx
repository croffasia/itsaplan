import { cn } from '@/lib/utils';

export interface CycleChartLegendItem {
  key: string;
  label: string;
  color: string;
  swatch: 'line' | 'dashed' | 'square';
}

// The names of a cycle chart's series, each beside a sample of how it is drawn.
export default function CycleChartLegend({ items }: { items: CycleChartLegendItem[] }) {
  return (
    <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground">
      {items.map((item) => (
        <span key={item.key} className="flex items-center gap-1.5">
          <span
            className={cn(
              'shrink-0',
              item.swatch === 'line' && 'h-0.5 w-3',
              item.swatch === 'dashed' && 'w-3 border-t border-dashed',
              item.swatch === 'square' && 'size-2.5 rounded-[2px]',
            )}
            style={
              item.swatch === 'dashed'
                ? { borderColor: item.color }
                : { backgroundColor: item.color }
            }
          />
          {item.label}
        </span>
      ))}
    </div>
  );
}
