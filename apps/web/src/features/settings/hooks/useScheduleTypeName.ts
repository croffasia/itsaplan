import { useTranslations } from 'next-intl';

// A schedule type's name. An event type is named after its event; a type with no message is
// listed by its id.
export function useScheduleTypeName() {
  const t = useTranslations('settings.schedules');
  return (id: string) => {
    for (const key of [`types.${id}`, `events.${id}`] as Parameters<typeof t.has>[0][]) {
      if (t.has(key)) return t(key);
    }
    return id;
  };
}
