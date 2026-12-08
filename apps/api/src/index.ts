import { startJobEnvMove } from '@repo/db';
import { app } from './app';
import { startBackgroundJobs } from './background';
import { applyEdition, startEditionJobs } from './shared/edition';

applyEdition();

// Bind the port. The app itself is assembled in ./app.ts (without `.listen()`)
// so tests can import it and drive routes in memory.
app.listen(Number(process.env.API_PORT ?? 3000));

startJobEnvMove('api');
startBackgroundJobs();
startEditionJobs();

console.log(`🦊 API running at http://${app.server?.hostname}:${app.server?.port}`);

export type { App } from './app';
