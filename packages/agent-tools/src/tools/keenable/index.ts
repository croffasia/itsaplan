import type { Integration } from '../../types';
import { keenableSearch } from './search';
import { keenableFetch } from './fetch';
import { keenableIcon } from './icon';
import { verifyKeenable } from './verify';

// Keenable's public endpoints need no key: they have an hourly limit and a monthly budget
// per IP address, shared with all other traffic from it. A key lifts both and is billed in
// credits, with a free monthly allowance.
export const keenable: Integration = {
  key: 'keenable',
  label: 'Keenable',
  description: 'Searches the web and reads pages.',
  icon: keenableIcon,
  website: 'https://keenable.ai',
  credentialSchema: [
    {
      key: 'apiKey',
      label: 'API key',
      type: 'secret',
      required: true,
      placeholder: 'keen_...',
      help: 'Lifts the keyless hourly limit and monthly budget, which are shared per IP address, and includes 100,000 free calls a month. Create a key in the [Keenable console](https://app.keenable.ai/console/api-keys).',
    },
  ],
  credentialOptional: true,
  verify: verifyKeenable,
  tools: [keenableSearch, keenableFetch],
};
