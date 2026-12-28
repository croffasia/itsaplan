// `agent` is the bot user whose approved call the api carries out itself (setActingUser).
export type McpCredential =
  | { kind: 'api-key'; apiKey: string }
  | { kind: 'oauth'; accessToken: string }
  | { kind: 'agent'; userId: string };
