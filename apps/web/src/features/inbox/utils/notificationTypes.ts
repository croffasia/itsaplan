import {
  AtSign,
  CircleDot,
  MessageSquare,
  SmilePlus,
  UserRound,
  type LucideIcon,
} from 'lucide-react';
import type { NotificationType } from '@/lib/api/endpoints/notifications';

export const NOTIFICATION_TYPES: NotificationType[] = [
  'assigned',
  'mentioned',
  'commented',
  'state_changed',
  'reacted',
];

export const NOTIFICATION_TYPE_ICON: Record<NotificationType, LucideIcon> = {
  assigned: UserRound,
  mentioned: AtSign,
  commented: MessageSquare,
  state_changed: CircleDot,
  reacted: SmilePlus,
};
