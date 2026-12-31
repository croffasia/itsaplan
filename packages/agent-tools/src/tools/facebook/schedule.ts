import { z } from 'zod';
import { toUnixSeconds } from '../time';

export function scheduleInput(limit: string) {
  return z.iso
    .datetime({ offset: true })
    .optional()
    .describe(
      `When to publish, as an ISO 8601 time with an offset, such as "2027-01-15T18:00:00+02:00". From 10 minutes to ${limit} ahead. Leave it out to publish now.`,
    );
}

export function scheduleParams(value: unknown) {
  const time = toUnixSeconds(value as string | undefined);
  if (time === undefined) return {};
  return {
    published: false,
    scheduled_publish_time: time,
    unpublished_content_type: 'SCHEDULED',
  };
}
