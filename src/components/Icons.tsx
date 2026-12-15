interface IconProps {
  size?: number;
  className?: string;
}

export function PlayIcon({ size = 18, className = '' }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className}>
      <path d="M7.5 5.2L19 12L7.5 18.8V5.2Z" fill="currentColor" />
    </svg>
  );
}

export function ClockIcon({ size = 18, className = '' }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className}>
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.9" />
      <path d="M12 7.2V12L15.2 14" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function ClockFilledIcon({ size = 18, className = '' }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className}>
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M12 2.5C6.753 2.5 2.5 6.753 2.5 12C2.5 17.247 6.753 21.5 12 21.5C17.247 21.5 21.5 17.247 21.5 12C21.5 6.753 17.247 2.5 12 2.5ZM12.9 7.25C12.9 6.753 12.497 6.35 12 6.35C11.503 6.35 11.1 6.753 11.1 7.25V12C11.1 12.295 11.244 12.572 11.486 12.74L14.986 15.17C15.394 15.453 15.955 15.352 16.238 14.944C16.521 14.536 16.42 13.975 16.012 13.692L12.9 11.53V7.25Z"
        fill="currentColor"
      />
    </svg>
  );
}

export function AchievementIcon({ size = 18, className = '' }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className={className}>
      <path
        d="M16.0408 3.10967C16.0519 3.11244 16.0629 3.11521 16.074 3.11798C16.2519 3.28538 16.4798 3.48993 16.6574 3.65028L18.7172 5.51548L21.1474 5.51552C21.5339 5.51512 22.1272 5.49768 22.4954 5.51972C22.5079 5.86945 22.499 6.23781 22.4976 6.58918L22.4963 8.21241C22.4963 8.48556 22.4889 8.79299 22.5009 9.06399C22.8891 9.40308 23.3105 9.83938 23.6852 10.1984L24.5185 11.003C24.704 11.181 24.9065 11.3643 25.0812 11.5492C24.7523 11.8997 24.3609 12.2496 24.0149 12.5871C23.7496 12.8458 23.46 13.1172 23.2007 13.379C23.0539 13.5271 22.5878 13.9302 22.4954 14.0604L22.4964 16.3473C22.4961 16.722 22.4813 17.2228 22.5051 17.5858C21.6079 17.6056 20.6704 17.5708 19.7702 17.5834C19.4177 17.5882 19.0607 17.5752 18.7077 17.59C18.4715 17.798 18.2405 18.0168 18.0084 18.2299C17.3685 18.8177 16.7034 19.3928 16.0692 19.9852C16.0156 19.9835 15.3793 19.3922 15.2937 19.3136L14.2205 18.3425C13.9556 18.1002 13.6559 17.8101 13.38 17.5861C12.132 17.5745 10.8574 17.583 9.60825 17.5875L9.6095 15.3009C9.60987 14.9502 9.62995 14.37 9.59686 14.0457C9.38684 13.8171 9.08035 13.5446 8.84988 13.3217C8.2344 12.7371 7.62487 12.1471 7.02138 11.5517C7.48223 11.0035 8.15604 10.5005 8.64671 9.96015C8.92472 9.65398 9.30501 9.35583 9.60231 9.04842C9.63223 8.50579 9.60943 7.82065 9.60968 7.26209C9.60992 6.72877 9.63109 6.03576 9.60206 5.51466L13.379 5.51424C13.4624 5.45132 13.6276 5.29436 13.7068 5.22163L14.3318 4.64236C14.4927 4.49345 14.6698 4.3572 14.8279 4.20759C15.2256 3.83128 15.6247 3.468 16.0408 3.10967ZM16.2984 15.1441C18.4249 15.0166 20.0364 13.2984 19.8944 11.3101C19.7524 9.3218 17.9108 7.81933 15.7851 7.95745C13.6674 8.09507 12.0682 9.80938 12.2097 11.7902C12.3512 13.771 14.18 15.2711 16.2984 15.1441Z"
        fill="currentColor"
      />
      <path
        d="M10.5796 27.2482L10.5946 27.2178C10.6637 27.1994 11.1028 27.2073 11.2013 27.2073L12.5581 27.2079L18.8771 27.2082L20.7463 27.2078C20.9703 27.2077 21.4955 27.2199 21.6915 27.1951C21.6866 27.4507 21.7047 27.9429 21.6833 28.1738C21.9076 28.1512 22.4193 28.1658 22.6671 28.1653C22.6633 28.4103 22.6625 28.6555 22.6647 28.9005C22.135 28.8864 21.5564 28.8974 21.0232 28.8977L18.1101 28.8968L9.61225 28.8984C9.61146 28.6591 9.61593 28.4013 9.60896 28.1635C9.93468 28.1663 10.2604 28.1666 10.5862 28.1644C10.5846 28.1377 10.5799 28.1016 10.5853 28.0767C10.5747 27.8117 10.5802 27.5152 10.5796 27.2482Z"
        fill="currentColor"
      />
      <path
        d="M10.1111 20.4406C10.9156 20.4414 11.8181 20.4199 12.6152 20.4466C12.9129 20.6365 13.3362 20.9724 13.6384 21.187C13.8641 21.3473 14.363 21.6964 14.542 21.8593C14.5565 22.269 14.5449 22.6874 14.5483 23.098C14.5562 24.0387 14.5359 24.9881 14.5484 25.928C13.872 25.9416 13.1686 25.9062 12.4823 25.9302C12.3662 25.6965 12.2321 25.3593 12.126 25.1135L11.4599 23.5694L10.6016 21.5834C10.4398 21.2096 10.261 20.817 10.1111 20.4406Z"
        fill="currentColor"
      />
      <path
        d="M20.1347 20.4451C20.2961 20.433 20.549 20.4387 20.7145 20.4391L21.6668 20.442C21.821 20.4425 22.0157 20.4481 22.1653 20.4361L20.6754 23.8948L20.1115 25.2027C20.0681 25.3033 19.8306 25.8838 19.7786 25.9262C19.689 25.9225 19.5893 25.922 19.4995 25.9239C18.9151 25.9356 18.313 25.9039 17.7297 25.9295C17.7089 25.5352 17.7271 24.9602 17.7271 24.5525L17.726 21.856C17.8073 21.792 17.9777 21.6979 18.0729 21.6424L18.6749 21.2922C19.1176 21.0343 19.6882 20.6754 20.1347 20.4451Z"
        fill="currentColor"
      />
    </svg>
  );
}

export function GamepadIcon({ size = 18, className = '' }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className}>
      <rect x="2.5" y="6.5" width="19" height="11" rx="5.5" stroke="currentColor" strokeWidth="1.8" />
      <path d="M8 10V14M6 12H10" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="15.3" cy="11.2" r="1.1" fill="currentColor" />
      <circle cx="17.5" cy="13" r="1.1" fill="currentColor" />
    </svg>
  );
}

export function SearchIcon({ size = 16, className = '' }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className}>
      <circle cx="11" cy="11" r="6.8" stroke="currentColor" strokeWidth="1.9" />
      <path d="M20 20L16.2 16.2" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
    </svg>
  );
}

export function FilterIcon({ size = 16, className = '' }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className}>
      <path d="M4 20V14M4 10V4M12 20V12M12 8V4M20 20V16M20 12V4M2 14H6M10 8H14M18 16H22" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export function ChevronIcon({
  size = 16,
  direction = 'down',
  className = '',
}: IconProps & { direction?: 'left' | 'right' | 'up' | 'down' }) {
  const rot =
    direction === 'left'
      ? 'rotate-90'
      : direction === 'right'
        ? '-rotate-90'
        : direction === 'up'
          ? 'rotate-180'
          : '';
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={`${rot} ${className}`}>
      <path d="M6 9L12 15L18 9" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function StarIcon({ size = 18, filled = false, className = '' }: IconProps & { filled?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className}>
      <path
        d="M12 3L14.9 8.9L21.4 9.8L16.7 14.4L17.8 20.9L12 17.8L6.2 20.9L7.3 14.4L2.6 9.8L9.1 8.9L12 3Z"
        fill={filled ? 'currentColor' : 'none'}
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function MoreIcon({ size = 18, className = '' }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className}>
      <circle cx="6" cy="12" r="1.8" fill="currentColor" />
      <circle cx="12" cy="12" r="1.8" fill="currentColor" />
      <circle cx="18" cy="12" r="1.8" fill="currentColor" />
    </svg>
  );
}

export function TvModeIcon({ size = 18, className = '' }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className}>
      <rect x="2.5" y="4.5" width="19" height="12.5" rx="2.5" stroke="currentColor" strokeWidth="1.8" />
      <path d="M8 20.5H16M12 17V20.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export function PlusIcon({ size = 16, className = '' }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className}>
      <path d="M12 5V19M5 12H19" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function GridIcon({ size = 16, className = '' }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className}>
      <rect x="3.5" y="3.5" width="6.5" height="6.5" rx="1.5" stroke="currentColor" strokeWidth="1.8" />
      <rect x="14" y="3.5" width="6.5" height="6.5" rx="1.5" stroke="currentColor" strokeWidth="1.8" />
      <rect x="3.5" y="14" width="6.5" height="6.5" rx="1.5" stroke="currentColor" strokeWidth="1.8" />
      <rect x="14" y="14" width="6.5" height="6.5" rx="1.5" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  );
}

export function ListIcon({ size = 16, className = '' }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className}>
      <path d="M8 6H20M8 12H20M8 18H20M4 6H4.01M4 12H4.01M4 18H4.01" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
    </svg>
  );
}

export function RefreshIcon({ size = 15, className = '' }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className}>
      <path d="M20 11A8 8 0 1 0 18.3 16M20 4V11H13" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function DownloadIcon({ size = 17, className = '' }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className}>
      <path d="M12 4V15M12 15L7.5 10.5M12 15L16.5 10.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M4.5 18.5H19.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function ImageIcon({ size = 16, className = '' }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className}>
      <rect x="3" y="4.5" width="18" height="15" rx="3" stroke="currentColor" strokeWidth="1.8" />
      <circle cx="8.5" cy="9.5" r="1.5" fill="currentColor" />
      <path d="M4.5 17L9.5 12L13 15.5L16 12.5L19.5 16.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function PlayCircleIcon({ size = 17, className = '' }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className}>
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.9" />
      <path d="M10 8.5L16 12L10 15.5V8.5Z" fill="currentColor" />
    </svg>
  );
}

export function EyeOffIcon({ size = 15, className = '' }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className}>
      <path d="M3 3L21 21" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
      <path
        d="M10.6 5.2A9.8 9.8 0 0 1 12 5C17 5 20.5 9 21.5 12C21 13.4 20 15 18.4 16.3M6.3 7.5C4.5 8.8 3.2 10.6 2.5 12C3.5 15 7 19 12 19C13.6 19 15 18.6 16.3 17.9"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function FolderIcon({ size = 15, className = '' }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className}>
      <path
        d="M3.5 7.5C3.5 6.4 4.4 5.5 5.5 5.5H9.5L11.5 7.5H18.5C19.6 7.5 20.5 8.4 20.5 9.5V16.5C20.5 17.6 19.6 18.5 18.5 18.5H5.5C4.4 18.5 3.5 17.6 3.5 16.5V7.5Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function WinMinimizeIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 16 16" fill="none">
      <path d="M3 8.5H13" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" />
    </svg>
  );
}

export function WinMaximizeIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 16 16" fill="none">
      <rect x="3.4" y="3.4" width="9.2" height="9.2" rx="1.5" stroke="currentColor" strokeWidth="1.35" />
    </svg>
  );
}

export function BarChartIcon({ size = 16, className = '' }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className}>
      <rect x="4" y="12" width="3.6" height="8" rx="1.4" fill="currentColor" opacity="0.65" />
      <rect x="10.2" y="7.5" width="3.6" height="12.5" rx="1.4" fill="currentColor" opacity="0.85" />
      <rect x="16.4" y="4" width="3.6" height="16" rx="1.4" fill="currentColor" />
    </svg>
  );
}

export function FlameIcon({ size = 16, className = '' }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className}>
      <path
        d="M12.6 2.8C13.8 5.6 11.4 7.4 10.6 9C9.8 10.6 10.5 12.1 11.6 12.8C12.3 11.5 13.7 10.4 14.4 8.6C16.8 10.4 18.2 12.9 18.2 15.2C18.2 18.6 15.4 21.2 12 21.2C8.6 21.2 5.8 18.6 5.8 15.2C5.8 11.5 8.6 7.5 12.6 2.8Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function CalendarListIcon({ size = 16, className = '' }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className}>
      <rect x="3.5" y="4.5" width="17" height="16" rx="3" stroke="currentColor" strokeWidth="1.8" />
      <path d="M8 2.8V6M16 2.8V6M3.5 9.5H20.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M8 13.5H16M8 17H13" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export function GripIcon({ size = 16, className = '' }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className}>
      <circle cx="9" cy="6.5" r="1.4" fill="currentColor" />
      <circle cx="15" cy="6.5" r="1.4" fill="currentColor" />
      <circle cx="9" cy="12" r="1.4" fill="currentColor" />
      <circle cx="15" cy="12" r="1.4" fill="currentColor" />
      <circle cx="9" cy="17.5" r="1.4" fill="currentColor" />
      <circle cx="15" cy="17.5" r="1.4" fill="currentColor" />
    </svg>
  );
}

export function CheckIcon({ size = 16, className = '' }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className}>
      <path
        d="M5.5 12.5L10 17L18.5 7.5"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function TrashIcon({ size = 15, className = '' }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className}>
      <path
        d="M4.5 7H19.5M9.5 7V5C9.5 4.45 9.95 4 10.5 4H13.5C14.05 4 14.5 4.45 14.5 5V7M7 7L7.8 18.2C7.88 19.22 8.73 20 9.75 20H14.25C15.27 20 16.12 19.22 16.2 18.2L17 7"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function WinCloseIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 16 16" fill="none">
      <path d="M3.6 3.6L12.4 12.4M12.4 3.6L3.6 12.4" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" />
    </svg>
  );
}

export function BugIcon({ size = 16, className = '' }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className}>
      <path
        d="M9 9.5V8a3 3 0 0 1 6 0v1.5M8 10h8a2 2 0 0 1 2 2v2a6 6 0 0 1-12 0v-2a2 2 0 0 1 2-2Z"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M6 12H3.5M20.5 12H18M6.5 16l-2.5 1.5M17.5 16l2.5 1.5M6.5 9.5L4.5 7.5M17.5 9.5l2-2M12 10v10"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function LightbulbIcon({ size = 16, className = '' }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className}>
      <path
        d="M9.5 18h5M10.5 21h3M12 3a6 6 0 0 0-3.75 10.68c.58.47 1 1.13 1.12 1.88l.08.44h5.1l.08-.44c.12-.75.54-1.41 1.12-1.88A6 6 0 0 0 12 3Z"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function ThumbUpIcon({ size = 14, className = '' }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className}>
      <path
        d="M7 11v9H4a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1h3Zm0 0 3.7-6.48a1.5 1.5 0 0 1 2.75.74L13 10h5.45a2 2 0 0 1 1.96 2.38l-1.1 5.6A2.5 2.5 0 0 1 16.86 20H7"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
