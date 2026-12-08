import { Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { PARAM_PLACES, PARAM_TYPES, type HttpToolParam } from './useHttpTools';

// One parameter the agent fills: its name, where it goes, its type, whether it must be
// given, and what it is for, which the model reads.
export default function HttpToolParamRow({
  param,
  onChange,
  onRemove,
}: {
  param: HttpToolParam;
  onChange: (patch: Partial<HttpToolParam>) => void;
  onRemove: () => void;
}) {
  const t = useTranslations('zuna.httpTools');
  return (
    <div className="space-y-2 rounded-md border p-3">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          dir="ltr"
          className="h-8 min-w-0 flex-1 font-mono text-xs"
          aria-label={t('paramName')}
          placeholder={t('paramName')}
          maxLength={64}
          value={param.name}
          onChange={(e) => onChange({ name: e.target.value })}
        />
        <Select value={param.in} onValueChange={(v) => onChange({ in: v as HttpToolParam['in'] })}>
          <SelectTrigger size="sm" className="w-24" aria-label={t('paramIn')}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {PARAM_PLACES.map((place) => (
              <SelectItem key={place} value={place}>
                {t(`in.${place}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={param.type}
          onValueChange={(v) => onChange({ type: v as HttpToolParam['type'] })}
        >
          <SelectTrigger size="sm" className="w-24" aria-label={t('paramType')}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {PARAM_TYPES.map((type) => (
              <SelectItem key={type} value={type}>
                {t(`type.${type}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <label className="flex items-center gap-1.5 text-xs">
          <Checkbox
            checked={param.required}
            onCheckedChange={(on) => onChange({ required: on === true })}
          />
          {t('required')}
        </label>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-8 text-muted-foreground hover:text-foreground"
          aria-label={t('removeParam')}
          onClick={onRemove}
        >
          <Trash2 className="size-4" />
        </Button>
      </div>
      <Input
        className="h-8 text-xs"
        aria-label={t('paramDescription')}
        placeholder={t('paramDescription')}
        maxLength={500}
        value={param.description}
        onChange={(e) => onChange({ description: e.target.value })}
      />
    </div>
  );
}
