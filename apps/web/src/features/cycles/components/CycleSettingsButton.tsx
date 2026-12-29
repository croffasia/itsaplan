import { useState } from 'react';
import { Settings2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { Column } from '@/lib/api/endpoints/columns';
import type { Team } from '@/lib/api/endpoints/teams';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import CycleFormPlace from './home/CycleFormPlace';
import CycleSettingsDialog from './CycleSettingsDialog';

type Props = { projectKey: string; columns: Column[] } | { workspaceId: number; teams: Team[] };

export default function CycleSettingsButton(props: Props) {
  const t = useTranslations('cycles.settings');
  const [open, setOpen] = useState(false);
  const [teamId, setTeamId] = useState<number>();
  const teams = 'teams' in props ? props.teams : [];
  const places = teams.map(({ id, ref, name, image }) => ({
    kind: 'team' as const,
    id,
    ref,
    name,
    image,
  }));
  const place = places.find((team) => team.id === teamId) ?? places[0];

  const target =
    'projectKey' in props ? { projectKey: props.projectKey } : place && { teamId: place.id };

  return (
    <>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button variant="ghost" size="icon" aria-label={t('title')} onClick={() => setOpen(true)}>
            <Settings2 />
          </Button>
        </TooltipTrigger>
        <TooltipContent>{t('title')}</TooltipContent>
      </Tooltip>
      {open && target && (
        <CycleSettingsDialog
          key={'projectKey' in target ? target.projectKey : target.teamId}
          target={target}
          source={
            'projectKey' in props
              ? { projectKey: props.projectKey }
              : { workspaceId: props.workspaceId, projectIds: null }
          }
          columns={'columns' in props ? props.columns : []}
          scope={
            place && (
              <CycleFormPlace
                value={place}
                places={places}
                onChange={(team) => setTeamId(team.id)}
              />
            )
          }
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
