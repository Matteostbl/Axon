import type { AppLanguage } from '../i18n/translations';
import type { KomaThemeId } from './themes';

export function isValidCustomAvatarUrl(url?: string): boolean {
  if (typeof url !== 'string' || !url.trim()) return false;
  return (
    url.startsWith('data:') ||
    url.startsWith('koma-art://') ||
    url.includes('avatars.steamstatic.com') ||
    url.includes('avatars.akamai.steamstatic.com')
  );
}

export function getAvatarInitials(displayName?: string): string {
  const clean = (displayName || '').trim();
  if (!clean) return 'A';
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

export interface AppSettings {
  displayName: string;
  avatarId: string;
  avatarUrl: string;
  avatarPosition: 'center' | 'top';
  language: AppLanguage;
  clock24h: boolean;
  hideHltbOnMultiplayer: boolean;
  startupMode: 'desktop' | 'tv';
  consoleDisplayId: string;
  launchGamesOnConsoleDisplay: boolean;
  consoleAudioDeviceId: string;
  launchAtLogin: boolean;
  startMinimized: boolean;
  xboxGuideGlobal: boolean;
  keepInTray: boolean;
  ecoModeOnGameLaunch: boolean;
  reopenAfterGameExit: boolean;
  autoTrackPlaytime: boolean;
  autoScanOnStartup: boolean;
  autoCheckUpdates: boolean;
  showStartupSplash: boolean;
  onboardingCompleted: boolean;
  reducedMotion: boolean;
  uiSounds: boolean;
  uiSoundVolume: number;
  accentTheme: KomaThemeId;
  steamId64: string;
  steamApiKey: string;
  steamGridDbApiKey: string;
  importFullSteamLibrary: boolean;
}

const SETTINGS_KEY = 'koma:v02:settings';

export const DEFAULT_SETTINGS: AppSettings = {
  displayName: 'Player',
  avatarId: 'none',
  avatarUrl: '',
  avatarPosition: 'center',
  language: 'fr',
  clock24h: true,
  hideHltbOnMultiplayer: true,
  startupMode: 'desktop',
  consoleDisplayId: 'auto',
  launchGamesOnConsoleDisplay: true,
  consoleAudioDeviceId: 'auto',
  launchAtLogin: false,
  startMinimized: false,
  xboxGuideGlobal: true,
  keepInTray: true,
  ecoModeOnGameLaunch: true,
  reopenAfterGameExit: false,
  autoTrackPlaytime: true,
  autoScanOnStartup: true,
  autoCheckUpdates: true,
  showStartupSplash: true,
  onboardingCompleted: false,
  reducedMotion: false,
  uiSounds: true,
  uiSoundVolume: 0.75,
  accentTheme: 'axon',
  steamId64: '',
  steamApiKey: '',
  steamGridDbApiKey: '',
  importFullSteamLibrary: true,
};

export function loadAppSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const rawObj = JSON.parse(raw) as Record<string, unknown>;
    const parsed = { ...DEFAULT_SETTINGS, ...rawObj } as AppSettings;
    let mutated = false;

    // Returning users who already configured AXON skip first-launch onboarding automatically
    if (typeof rawObj.onboardingCompleted !== 'boolean') {
      parsed.onboardingCompleted = true;
      mutated = true;
    }

    // Always lock to the official AXON theme
    if (parsed.accentTheme !== 'axon') {
      parsed.accentTheme = 'axon';
      mutated = true;
    }

    // Clamp UI sound volume cleanly
    if (
      typeof parsed.uiSoundVolume !== 'number' ||
      !Number.isFinite(parsed.uiSoundVolume) ||
      parsed.uiSoundVolume < 0.1 ||
      parsed.uiSoundVolume > 1
    ) {
      parsed.uiSoundVolume = DEFAULT_SETTINGS.uiSoundVolume;
      mutated = true;
    }

    // Migrate away from removed preset avatars while preserving custom uploads and Steam avatars
    if (!isValidCustomAvatarUrl(parsed.avatarUrl)) {
      if (parsed.avatarId !== 'none' || parsed.avatarUrl !== '') {
        parsed.avatarId = 'none';
        parsed.avatarUrl = '';
        parsed.avatarPosition = 'center';
        mutated = true;
      }
    }

    if (mutated) {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(parsed));
    }
    return parsed;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveAppSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage quota error
  }
}
