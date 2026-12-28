import type { ReactNode } from 'react';
import SettingsFormsExampleInput from './SettingsFormsExampleInput';

// A field of an example form: its label over the input.
export default function SettingsFormsExampleField({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <p className="text-sm leading-none font-medium">{label}</p>
      <SettingsFormsExampleInput className={className}>{children}</SettingsFormsExampleInput>
    </div>
  );
}
