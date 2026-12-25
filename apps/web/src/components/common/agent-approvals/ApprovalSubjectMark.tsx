'use client';

import {
  BookOpen,
  Box,
  CalendarClock,
  CirclePlay,
  CircleDot,
  ClipboardClock,
  ClipboardList,
  FileText,
  Inbox,
  LayoutDashboard,
  LayoutList,
  ListChecks,
  Mail,
  Navigation2,
  Paperclip,
  ShieldCheck,
  Shapes,
  StickyNote,
  Tags,
  TextCursorInput,
  Webhook,
  Workflow,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import type { ApprovalSubjectCard } from '@/lib/api/endpoints/agentApprovals';
import Avatar from '@/components/common/Avatar';
import StateIcon from '@/components/common/StateIcon';
import { isPersonal } from '@/utils/agentApproval';

const ICONS: Record<string, LucideIcon> = {
  issue: CircleDot,
  document: FileText,
  noteBoard: StickyNote,
  initiative: Navigation2,
  cycle: CirclePlay,
  project: Box,
  file: Paperclip,
  checklist: ListChecks,
  worklog: ClipboardClock,
  labelGroup: Tags,
  field: TextCursorInput,
  template: ClipboardList,
  view: LayoutList,
  dashboard: LayoutDashboard,
  action: Zap,
  webhook: Webhook,
  schedule: CalendarClock,
  skill: BookOpen,
  role: ShieldCheck,
  invite: Mail,
  workflow: Workflow,
  request: Inbox,
};

export default function ApprovalSubjectMark({
  kind,
  card,
}: {
  kind: string;
  card: ApprovalSubjectCard;
}) {
  const { state, color, icon, person } = card;
  const Icon = ICONS[kind] ?? Shapes;
  let mark = <Icon className="size-4 text-muted-foreground" />;
  if (person && isPersonal(kind)) {
    mark = <Avatar name={person.name} image={person.image} className="size-5 text-[9px]" />;
  } else if (state) {
    mark = <StateIcon stateType={state.type} color={state.color} />;
  } else if (color) {
    mark = <span className="size-2.5 rounded-full" style={{ backgroundColor: color }} />;
  } else if (kind === 'document' && icon) {
    mark = <span className="text-base leading-5">{icon}</span>;
  }
  return <span className="grid h-5 min-w-4 shrink-0 place-items-center">{mark}</span>;
}
