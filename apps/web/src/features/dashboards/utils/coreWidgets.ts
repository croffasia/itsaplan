import { WIDGET_DEFAULTS, type CoreWidgetType } from '@/utils/dashboardWidgets';
import type { WidgetKind } from '@/utils/dashboardWidgetKinds';
import WidgetBody from '../components/WidgetBody';
import WidgetSettings, { hasWidgetSettings } from '../components/WidgetSettings';
import ActiveCyclesWidget from '../components/widgets/ActiveCyclesWidget';
import ActiveCyclesWidgetSettings from '../components/widgets/ActiveCyclesWidgetSettings';
import TeamVelocityWidget from '../components/widgets/TeamVelocityWidget';
import TeamVelocityWidgetSettings from '../components/widgets/TeamVelocityWidgetSettings';
import PeopleLoadWidget from '../components/widgets/PeopleLoadWidget';
import PeopleLoadWidgetSettings from '../components/widgets/PeopleLoadWidgetSettings';
import InitiativesWidget from '../components/widgets/InitiativesWidget';
import InitiativesWidgetSettings from '../components/widgets/InitiativesWidgetSettings';
import InitiativeWidget from '../components/widgets/InitiativeWidget';
import InitiativeWidgetSettings from '../components/widgets/InitiativeWidgetSettings';
import TextWidget from '../components/widgets/TextWidget';
import { WIDGET_PREVIEWS } from './widgetPreviews';

type Parts = Pick<WidgetKind, 'Body' | 'Settings' | 'hasSettings' | 'where' | 'needs'>;

const kind = (type: CoreWidgetType, group: string, parts: Parts): WidgetKind => ({
  type,
  group,
  ...WIDGET_DEFAULTS[type],
  preview: WIDGET_PREVIEWS[type],
  ...parts,
});

// A widget of the first set, drawn and set up by the switches of WidgetBody and WidgetSettings.
const switched = (type: CoreWidgetType, group: string, parts: Parts = {}) =>
  kind(type, group, {
    Body: WidgetBody,
    Settings: WidgetSettings,
    hasSettings: (project) => hasWidgetSettings(type, project.merged != null),
    ...parts,
  });

const home = (project: { merged?: unknown }) => project.merged != null;
const cycles = { needs: 'cycles' } as const;
const initiatives = { needs: 'initiatives' } as const;

// The core's widgets, in the order the add panel lists them in their groups.
export const CORE_WIDGETS: WidgetKind[] = [
  switched('stat', 'issues'),
  switched('breakdown', 'issues'),
  switched('throughput', 'issues'),
  switched('burnup', 'issues'),
  switched('pulse', 'issues'),
  kind('people_load', 'issues', { Body: PeopleLoadWidget, Settings: PeopleLoadWidgetSettings }),
  switched('recent_issues', 'issues'),
  switched('activity_feed', 'issues'),
  kind('active_cycle', 'cycles', {
    ...cycles,
    Body: ActiveCyclesWidget,
    Settings: ActiveCyclesWidgetSettings,
    hasSettings: home,
  }),
  switched('velocity', 'cycles', cycles),
  kind('team_velocity', 'cycles', {
    ...cycles,
    where: 'home',
    Body: TeamVelocityWidget,
    Settings: TeamVelocityWidgetSettings,
    hasSettings: (project) => project.project.pointsEstimateEnabled,
  }),
  switched('cycle_people', 'cycles', cycles),
  switched('cycle_time', 'cycles', cycles),
  kind('initiatives', 'initiatives', {
    ...initiatives,
    Body: InitiativesWidget,
    Settings: InitiativesWidgetSettings,
  }),
  kind('initiative', 'initiatives', {
    ...initiatives,
    Body: InitiativeWidget,
    Settings: InitiativeWidgetSettings,
  }),
  switched('agent_runs', 'agents'),
  switched('agent_health', 'agents'),
  switched('webhook_health', 'agents'),
  switched('agent_workload', 'agents'),
  kind('text', 'other', { Body: TextWidget }),
];
