// A group of the picker that holds nothing yet: its heading and a line that says so.
export function AgentPickerEmptyGroup({
  heading,
  text,
  className,
}: {
  heading: string;
  text: string;
  className?: string;
}) {
  return (
    <div className={className}>
      <p className="py-1 ps-2 text-xs font-medium text-muted-foreground">{heading}</p>
      <p className="px-2 pb-1.5 text-xs text-muted-foreground">{text}</p>
    </div>
  );
}
