import { useFormatter } from 'next-intl';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { CycleMeasure } from '@/lib/api/endpoints/cycles';
import { formatMinutes } from '@/utils/estimate';
import { projectFeatures } from '@/utils/projectFeatures';

type CapacityUnit = 'minutes' | 'points' | 'issues';

// What a cycle's capacity is counted in, as the project estimates: time, the unit people
// plan their days in, then story points, else issues. `amount` reads a measure in it and
// `text` writes one; a time holds its space unbroken.
export default function useCapacityFormat(project: ProjectDetail) {
  const format = useFormatter();
  const features = projectFeatures(project.project);
  let unit: CapacityUnit = 'issues';
  if (features.timeEstimate) unit = 'minutes';
  else if (features.pointsEstimate) unit = 'points';
  return {
    unit,
    amount: (measure: CycleMeasure) => measure[unit],
    text: (value: number) =>
      unit === 'minutes'
        ? formatMinutes(Math.round(value)).replaceAll(' ', ' ')
        : format.number(value, { maximumFractionDigits: 1 }),
  };
}
