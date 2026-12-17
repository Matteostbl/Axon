import { version } from '../../package.json';

// The installed version is known before any update checks. Vite previews use the build version.
export const appVersion = window.komaWindow?.appVersion || version;
