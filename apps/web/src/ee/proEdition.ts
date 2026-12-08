import { runtimeEnv } from '@/utils/runtimeEnv';

// With EDITION=pro this edition ships its own paid features, so the core's "Needs Pro"
// prompts are hidden. Read at runtime, so one image serves both modes.
const proEdition = runtimeEnv().edition === 'pro';

export default proEdition;
