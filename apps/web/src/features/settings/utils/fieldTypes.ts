import { useTranslations } from 'next-intl';
import type { CustomFieldType, MemberScope } from '@/lib/api/endpoints/customFields';

// Every field type, in the order the picker shows them. Also the list a pasted
// transfer payload is validated against.
export const FIELD_TYPES: CustomFieldType[] = [
  'text',
  'markdown',
  'url',
  'number',
  'boolean',
  'date',
  'datetime',
  'datetime_range',
  'select',
  'multi_select',
  'member',
  'multi_member',
];

// Who a member field may hold, in the order the picker shows them.
export const MEMBER_SCOPES: MemberScope[] = ['all', 'humans', 'agents'];

// Display labels for the field types. The stored value stays the enum key; a few
// read as jargon when shown raw, so they map to plain words in the messages.
export function useFieldTypeLabel() {
  const t = useTranslations('settings.customFields.fieldTypes');
  return (fieldType: CustomFieldType) => t(fieldType);
}
