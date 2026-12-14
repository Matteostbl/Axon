import { useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { getAvatarInitials, type AppSettings } from '../data/avatars';
import type { SteamSyncResult } from '../types/electron';
import { komaSound } from '../services/soundService';
import { KomaLogo } from './KomaLogo';

interface OnboardingModalProps {
  open: boolean;
  settings: AppSettings;
  gamesCount: number;
  steamSyncInfo: SteamSyncResult | null;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onShowToast: (msg: string) => void;
  onComplete: () => void;
}

export function OnboardingModal({
  open,
  settings,
  gamesCount,
  steamSyncInfo,
  onUpdateSettings,
  onShowToast,
  onComplete,
}: OnboardingModalProps) {
  const [step, setStep] = useState<0 | 1 | 2>(0);
  const [shortcutCreated, setShortcutCreated] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const isFr = settings.language === 'fr';
  const hasAvatar = Boolean(settings.avatarUrl && settings.avatarUrl.trim());
  const initials = getAvatarInitials(settings.displayName);

  const handleUploadAvatar = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const size = 256;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        const dataUrl = canvas.toDataURL('image/webp', 0.88);
        onUpdateSettings({
          avatarId: 'custom',
          avatarUrl: dataUrl,
          avatarPosition: 'center',
        });
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleFinish = () => {
    komaSound.playConfirm();
    onUpdateSettings({ onboardingCompleted: true });
    onComplete();
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.25 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-6 backdrop-blur-lg"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 18 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
            className="relative w-full max-w-[560px] overflow-hidden rounded-[28px] bg-[#111218]/96 p-7 shadow-[0_36px_100px_rgba(0,0,0,0.9)] backdrop-blur-2xl"
          >
            {/* Subtle top ultraviolet glow */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-24 left-1/2 h-48 w-96 -translate-x-1/2 rounded-full opacity-25 blur-3xl"
              style={{ background: 'var(--koma-gradient)' }}
            />

            {/* Header: Logo + Step indicators + Skip */}
            <div className="relative z-10 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <KomaLogo size={26} />
                <span className="text-sm font-bold tracking-tight text-white/95">AXON</span>
              </div>

              <div className="flex items-center gap-1.5">
                {[0, 1, 2].map((idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setStep(idx as 0 | 1 | 2)}
                    className={`h-1.5 cursor-pointer rounded-full transition-all ${
                      step === idx ? 'w-7 bg-koma-accent' : 'w-2 bg-white/20 hover:bg-white/35'
                    }`}
                  />
                ))}
              </div>

              <button
                type="button"
                onClick={handleFinish}
                className="cursor-pointer rounded-full px-3 py-1 text-xs font-medium text-white/45 transition hover:bg-white/[0.06] hover:text-white/85"
              >
                {isFr ? 'Passer' : 'Skip'}
              </button>
            </div>

            {/* Body */}
            <div className="relative z-10 mt-6 min-h-[290px]">
              {step === 0 && (
                <motion.div
                  key="step-0"
                  initial={{ opacity: 0, x: 12 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.22 }}
                  className="space-y-5"
                >
                  <div>
                    <h2 className="text-2xl font-bold tracking-tight text-white">
                      {isFr ? 'Bienvenue sur AXON' : 'Welcome to AXON'}
                    </h2>
                    <p className="mt-1.5 text-sm leading-relaxed text-white/55">
                      {isFr
                        ? 'Tous tes jeux PC dans un seul launcher pensé pour le bureau et le canapé.'
                        : 'All your PC games in one launcher crafted for desktop and couch gaming.'}
                    </p>
                  </div>

                  {/* Language choice */}
                  <div className="flex items-center justify-between rounded-[16px] bg-white/[0.04] px-4 py-3">
                    <span className="text-xs font-semibold text-white/80">
                      {isFr ? 'Langue de l’interface' : 'Interface language'}
                    </span>
                    <div className="flex items-center gap-1 rounded-[10px] bg-[#07080B]/60 p-1">
                      <button
                        type="button"
                        onClick={() => onUpdateSettings({ language: 'fr' })}
                        className={`cursor-pointer rounded-[7px] px-3 py-1 text-xs font-semibold transition ${
                          isFr ? 'bg-white/95 text-[#07080B]' : 'text-white/55 hover:text-white'
                        }`}
                      >
                        Français
                      </button>
                      <button
                        type="button"
                        onClick={() => onUpdateSettings({ language: 'en' })}
                        className={`cursor-pointer rounded-[7px] px-3 py-1 text-xs font-semibold transition ${
                          !isFr ? 'bg-white/95 text-[#07080B]' : 'text-white/55 hover:text-white'
                        }`}
                      >
                        English
                      </button>
                    </div>
                  </div>

                  {/* Profile name + photo */}
                  <div className="flex items-center gap-4 rounded-[18px] bg-white/[0.04] p-4">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      style={
                        !hasAvatar
                          ? {
                              background:
                                'linear-gradient(135deg, rgba(var(--koma-accent-rgb), 0.36), rgba(255,255,255,0.08))',
                            }
                          : undefined
                      }
                      className="group relative flex h-16 w-16 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-full bg-white/[0.08] transition hover:scale-105"
                    >
                      {hasAvatar ? (
                        <img
                          src={settings.avatarUrl}
                          alt={settings.displayName}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <span className="text-lg font-bold text-white/95">{initials}</span>
                      )}
                      <span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/55 text-[10px] font-semibold text-white opacity-0 transition group-hover:opacity-100">
                        {isFr ? 'Photo' : 'Photo'}
                      </span>
                    </button>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleUploadAvatar}
                      className="hidden"
                    />

                    <div className="flex-1">
                      <label className="mb-1 block text-xs font-medium text-white/50">
                        {isFr ? 'Ton pseudo' : 'Your display name'}
                      </label>
                      <input
                        type="text"
                        value={settings.displayName}
                        onChange={(e) => onUpdateSettings({ displayName: e.target.value })}
                        placeholder={isFr ? 'Ton pseudo…' : 'Your gamertag…'}
                        maxLength={24}
                        className="h-10 w-full rounded-[12px] bg-[#07080B]/70 px-3.5 text-sm font-medium text-white outline-none focus:bg-[#07080B]"
                      />
                    </div>
                  </div>
                </motion.div>
              )}

              {step === 1 && (
                <motion.div
                  key="step-1"
                  initial={{ opacity: 0, x: 12 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.22 }}
                  className="space-y-4"
                >
                  <div>
                    <h2 className="text-2xl font-bold tracking-tight text-white">
                      {isFr ? 'Bibliothèques détectées' : 'Detected libraries'}
                    </h2>
                    <p className="mt-1.5 text-sm leading-relaxed text-white/55">
                      {isFr
                        ? 'AXON scanne automatiquement Steam, Riot Games, Epic, GOG, Ubisoft, Rockstar, Xbox et tes jeux locaux.'
                        : 'AXON automatically scans Steam, Riot Games, Epic, GOG, Ubisoft, Rockstar, Xbox, and local PC games.'}
                    </p>
                  </div>

                  <div className="rounded-[18px] bg-white/[0.04] p-4">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-white/55">
                        {isFr ? 'Jeux déjà détectés sur ce PC' : 'Games detected on this PC'}
                      </span>
                      <span className="rounded-full bg-koma-accent/20 px-3 py-0.5 text-xs font-bold text-koma-accent">
                        {gamesCount} {isFr ? (gamesCount > 1 ? 'jeux' : 'jeu') : gamesCount === 1 ? 'game' : 'games'}
                      </span>
                    </div>

                    {steamSyncInfo && steamSyncInfo.localUsers.length > 0 && (
                      <div className="mt-4">
                        <div className="mb-2 text-xs font-medium text-white/55">
                          {isFr
                            ? 'Sélectionne ton compte Steam local (temps de jeu & succès) :'
                            : 'Select your local Steam account (playtime & achievements):'}
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {steamSyncInfo.localUsers.map((u) => {
                            const active = settings.steamId64 === u.steamId64;
                            return (
                              <button
                                key={u.steamId64}
                                type="button"
                                onClick={() => {
                                  komaSound.playTabSwitch();
                                  onUpdateSettings({
                                    steamId64: u.steamId64,
                                    displayName:
                                      settings.displayName === 'Player'
                                        ? u.personaName
                                        : settings.displayName,
                                  });
                                }}
                                className={`cursor-pointer rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                                  active
                                    ? 'bg-koma-accent text-[#07080B]'
                                    : 'bg-white/[0.07] text-white/85 hover:bg-white/[0.14]'
                                }`}
                              >
                                {u.personaName}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="rounded-[16px] bg-white/[0.03] px-4 py-3 text-xs leading-relaxed text-white/50">
                    {isFr
                      ? 'Astuce : tu peux ajouter une clé Steam Web API ou SteamGridDB plus tard dans Paramètres → Intégrations.'
                      : 'Tip: you can add a Steam Web API or SteamGridDB key anytime in Settings → Integrations.'}
                  </div>
                </motion.div>
              )}

              {step === 2 && (
                <motion.div
                  key="step-2"
                  initial={{ opacity: 0, x: 12 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.22 }}
                  className="space-y-4"
                >
                  <div>
                    <h2 className="text-2xl font-bold tracking-tight text-white">
                      {isFr ? 'Bureau & Console TV' : 'Desktop & Console TV'}
                    </h2>
                    <p className="mt-1.5 text-sm leading-relaxed text-white/55">
                      {isFr
                        ? 'Passe du mode Bureau au mode Console TV en un clic, ou appuie sur le bouton Xbox de ta manette à tout moment.'
                        : 'Switch between Desktop and 10-foot Console TV mode in one click, or press your controller’s Xbox Guide button anytime.'}
                    </p>
                  </div>

                  <div className="space-y-2.5 rounded-[18px] bg-white/[0.04] p-4">
                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <div className="text-xs font-semibold text-white/95">
                          {isFr
                            ? 'Lancer AXON au démarrage de Windows'
                            : 'Launch AXON on Windows startup'}
                        </div>
                        <div className="mt-0.5 text-[11px] text-white/45">
                          {isFr
                            ? 'Garde le bouton Xbox et le suivi de temps de jeu toujours prêts.'
                            : 'Keeps controller wake and playtime tracking always ready.'}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          const next = !settings.launchAtLogin;
                          onUpdateSettings({ launchAtLogin: next });
                          await window.komaWindow?.setLoginItem?.({
                            openAtLogin: next,
                            startMinimized: settings.startMinimized,
                          });
                        }}
                        className={`relative h-7 w-12 shrink-0 cursor-pointer rounded-full transition-colors ${
                          settings.launchAtLogin ? 'bg-koma-accent' : 'bg-white/[0.12]'
                        }`}
                      >
                        <span
                          className={`absolute top-1 left-1 h-5 w-5 rounded-full bg-[#07080B] transition-transform ${
                            settings.launchAtLogin ? 'translate-x-5' : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </div>

                    <div className="h-px bg-white/[0.06]" />

                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <div className="text-xs font-semibold text-white/95">
                          {isFr ? 'Raccourci sur le Bureau' : 'Desktop shortcut'}
                        </div>
                        <div className="mt-0.5 text-[11px] text-white/45">
                          {isFr
                            ? 'Accès instantané à AXON depuis ton Bureau Windows.'
                            : 'Instant one-click access from your Windows Desktop.'}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          komaSound.playConfirm();
                          const res = await window.komaWindow?.createDesktopShortcut?.();
                          if (res?.ok) {
                            setShortcutCreated(true);
                            onShowToast(
                              isFr
                                ? 'Raccourci AXON créé sur le Bureau.'
                                : 'AXON Desktop shortcut created.'
                            );
                          }
                        }}
                        className={`h-8 shrink-0 cursor-pointer rounded-full px-3.5 text-xs font-semibold transition ${
                          shortcutCreated
                            ? 'bg-[#4ADE80]/15 text-[#4ADE80]'
                            : 'bg-white/[0.09] text-white/90 hover:bg-white/[0.16]'
                        }`}
                      >
                        {shortcutCreated
                          ? isFr
                            ? '✓ Créé'
                            : '✓ Created'
                          : isFr
                            ? 'Créer'
                            : 'Create'}
                      </button>
                    </div>
                  </div>
                </motion.div>
              )}
            </div>

            {/* Footer Navigation */}
            <div className="relative z-10 mt-6 flex items-center justify-between">
              {step > 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    komaSound.playBack();
                    setStep((s) => (s - 1) as 0 | 1 | 2);
                  }}
                  className="h-10 cursor-pointer rounded-full bg-white/[0.06] px-5 text-xs font-semibold text-white/80 transition hover:bg-white/[0.12] hover:text-white"
                >
                  {isFr ? 'Retour' : 'Back'}
                </button>
              ) : (
                <div />
              )}

              {step < 2 ? (
                <button
                  type="button"
                  onClick={() => {
                    komaSound.playTabSwitch();
                    setStep((s) => (s + 1) as 0 | 1 | 2);
                  }}
                  className="h-10 cursor-pointer rounded-full bg-white/95 px-6 text-xs font-bold text-[#07080B] transition hover:bg-white"
                >
                  {isFr ? 'Continuer' : 'Continue'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleFinish}
                  className="h-10 cursor-pointer rounded-full bg-koma-accent px-6 text-xs font-bold text-[#07080B] transition hover:brightness-105"
                >
                  {isFr ? 'Ouvrir ma bibliothèque' : 'Open my library'}
                </button>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
