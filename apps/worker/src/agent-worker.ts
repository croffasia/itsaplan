import { enqueueDueSchedules } from './schedules';
import { createEmailSchedulePoller } from './email-schedules';
import { startPollLoop, type WorkerHandle } from './poll-loop';

// Queues the runs of due agent schedules (cron and email triggers). Running them is the
// api's: the agent runtime and the model credentials live there, and it drains the queue
// itself. Email polling runs on its own loop so slow IMAP servers do not delay cron ticks.
export function startAgentWorker(): WorkerHandle {
  const cron = startPollLoop(
    'agent-worker',
    enqueueDueSchedules,
    (jobs) => jobs.agentRuns.pollIntervalMs,
  );
  const emailPoller = createEmailSchedulePoller();
  const email = startPollLoop(
    'email-schedule-worker',
    emailPoller.tick,
    (jobs) => jobs.agentRuns.pollIntervalMs,
  );
  return {
    stop() {
      cron.stop();
      email.stop();
    },
  };
}
