import { CircleCheck, LayoutDashboard } from 'lucide-react';
import EmptyArtIcon from '@/components/common/EmptyArtIcon';

// The widgets of a dashboard, placed as on its icon: a chart by status, a number and a trend.
export default function HomeDashboardsEmptyArt() {
  return (
    <>
      <g className="fill-card stroke-muted-foreground/40">
        <rect x="30.5" y="4.5" width="61" height="43" rx="8.5" />
        <rect x="30.5" y="55.5" width="61" height="28" rx="8.5" />
        <rect x="99.5" y="4.5" width="61" height="28" rx="8.5" />
        <rect x="99.5" y="40.5" width="61" height="43" rx="8.5" />
      </g>
      <circle
        className="fill-none stroke-muted-foreground/25"
        strokeWidth="5"
        cx="54"
        cy="26"
        r="11"
      />
      <path
        className="fill-none stroke-muted-foreground"
        strokeWidth="5"
        d="M54 15A11 11 0 1 1 43.54 29.4"
      />
      <EmptyArtIcon icon={CircleCheck} cx={45} cy={69.5} />
      <rect className="fill-primary" x="104" y="9" width="19" height="19" rx="5" />
      <EmptyArtIcon
        icon={LayoutDashboard}
        cx={113.5}
        cy={18.5}
        size={12}
        className="text-primary-foreground"
      />
      <path
        className="stroke-muted-foreground/40"
        strokeWidth="3"
        strokeLinecap="round"
        d="M75.5 21.5H82.5M75.5 30.5H80.5M59.5 69.5H78.5M131.5 18.5H149.5"
      />
      <path
        className="fill-none stroke-muted-foreground"
        strokeWidth="1.5"
        strokeLinecap="round"
        d="M110 73C118 73 119 62.5 127 62.5C135 62.5 137 67 143 60.5C146.5 56.5 147.5 52.5 150 51.5"
      />
      <circle className="fill-primary" cx="150" cy="51.5" r="2.5" />
    </>
  );
}
