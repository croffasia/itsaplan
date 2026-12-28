// The values .env.example, .env.test.example, the compose files and the Helm quick start publish.
// Their checks pass, so an instance can run with one and anyone may read it.
const EXAMPLE_AUTH_SECRETS = [
  'change-me-please-generate-a-real-secret',
  'test-secret-not-for-production-use-only',
];
const EXAMPLE_DATABASE_PASSWORDS = ['itsaplan', 'changeme'];
const EXAMPLE_STORAGE_SECRETS = ['minioadmin'];

export const PROBLEM_KEYS = [
  'exampleAuthSecret',
  'exampleDatabasePassword',
  'exampleStorageSecret',
] as const;

export interface InstanceProblem {
  key: (typeof PROBLEM_KEYS)[number];
  severity: 'critical' | 'warning';
}

function databasePassword(): string {
  try {
    return decodeURIComponent(new URL(process.env.DATABASE_URL ?? '').password);
  } catch {
    return '';
  }
}

// The auth secret is critical because whoever reaches the api can sign a session with it. The
// compose files and the chart keep Postgres and the object store off the public network, so
// their values need a way into that network first.
export function listInstanceProblems(): InstanceProblem[] {
  const checks: [InstanceProblem, boolean][] = [
    [
      { key: 'exampleAuthSecret', severity: 'critical' },
      EXAMPLE_AUTH_SECRETS.includes(process.env.BETTER_AUTH_SECRET ?? ''),
    ],
    [
      { key: 'exampleDatabasePassword', severity: 'warning' },
      EXAMPLE_DATABASE_PASSWORDS.includes(databasePassword()),
    ],
    [
      { key: 'exampleStorageSecret', severity: 'warning' },
      EXAMPLE_STORAGE_SECRETS.includes(process.env.S3_SECRET_ACCESS_KEY ?? ''),
    ],
  ];
  return checks.filter(([, found]) => found).map(([problem]) => problem);
}
