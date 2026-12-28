import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

export default function SettingsFormsExamplePane({
  icon: Icon,
  title,
  hint,
  note,
  children,
}: {
  icon: LucideIcon;
  title: string;
  hint: string;
  note?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3">
      <div>
        <h3 className="flex items-center gap-2 text-sm font-semibold">
          <Icon className="size-4 text-muted-foreground" />
          {title}
        </h3>
        <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
      </div>
      <div className="flex flex-1 flex-col rounded-xl bg-muted/50 p-5">{children}</div>
      {note}
    </section>
  );
}
