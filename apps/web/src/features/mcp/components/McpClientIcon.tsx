import { MCP_CLIENT_ICONS, type McpClientIconName } from '../utils/clientIcons';

export default function McpClientIcon({ name }: { name: McpClientIconName }) {
  const icon: { path: string; color?: string } = MCP_CLIENT_ICONS[name];
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d={icon.path} fill={icon.color ?? 'currentColor'} fillRule="evenodd" />
    </svg>
  );
}
