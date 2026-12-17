import { appVersion } from '../services/appVersion';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { AppLanguage } from '../i18n/translations';
import type { AppDiagnosticsInfo, CommunityFeatureItem } from '../types/electron';
import { openExternalUrl } from '../services/scannerService';
import { komaSound } from '../services/soundService';
import { BugIcon, LightbulbIcon, PlusIcon, RefreshIcon, ThumbUpIcon } from './Icons';

export type FeedbackSubTab = 'features' | 'bug';

interface FeedbackPanelProps {
  language: AppLanguage;
  initialSubTab?: FeedbackSubTab;
  gamesCount: number;
  currentMode: 'desktop' | 'tv';
  onShowToast: (msg: string) => void;
}

const BUG_CATEGORIES = [
  { id: 'ui', fr: 'Interface', en: 'Interface' },
  { id: 'library', fr: 'Bibliothèque & scan', en: 'Library & scan' },
  { id: 'launch', fr: 'Lancement de jeu', en: 'Game launch' },
  { id: 'controller', fr: 'Manette & mode TV', en: 'Controller & TV mode' },
  { id: 'playtime', fr: 'Temps de jeu', en: 'Playtime tracking' },
  { id: 'other', fr: 'Autre', en: 'Other' },
] as const;

const DEFAULT_REPO = 'Matteostbl/Axon';

export function FeedbackPanel({
  language,
  initialSubTab = 'features',
  gamesCount,
  currentMode,
  onShowToast,
}: FeedbackPanelProps) {
  const isFr = language === 'fr';
  const [subTab, setSubTab] = useState<FeedbackSubTab>(initialSubTab);

  // Diagnostics (anonymous, zero private paths or keys)
  const [diagnostics, setDiagnostics] = useState<AppDiagnosticsInfo | null>(null);

  // Community Feature Requests state
  const [features, setFeatures] = useState<CommunityFeatureItem[]>([]);
  const [featuresLoading, setFeaturesLoading] = useState(false);
  const [featuresError, setFeaturesError] = useState<string | null>(null);
  const [featureSort, setFeatureSort] = useState<'votes' | 'recent'>('votes');
  const [showIdeaForm, setShowIdeaForm] = useState(false);
  const [ideaTitle, setIdeaTitle] = useState('');
  const [ideaDetails, setIdeaDetails] = useState('');

  // Bug Report state
  const [bugCategory, setBugCategory] = useState<string>('ui');
  const [bugTitle, setBugTitle] = useState('');
  const [bugDetails, setBugDetails] = useState('');
  const [includeDiagnostics, setIncludeDiagnostics] = useState(true);

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  useEffect(() => {
    let active = true;
    void window.komaWindow?.getDiagnostics?.().then((info) => {
      if (active && info) setDiagnostics(info);
    });
    return () => {
      active = false;
    };
  }, []);

  const loadFeatures = useCallback(async (force = false) => {
    setFeaturesLoading(true);
    setFeaturesError(null);
    try {
      const res = await window.komaWindow?.listFeatureRequests?.({ force });
      if (res) {
        setFeatures(res.items || []);
        if (!res.ok && res.error) setFeaturesError(res.error);
      }
    } catch {
      setFeaturesError(isFr ? 'Impossible de charger les idées.' : 'Unable to load feature ideas.');
    } finally {
      setFeaturesLoading(false);
    }
  }, [isFr]);

  useEffect(() => {
    if (subTab === 'features') {
      void loadFeatures(false);
    }
  }, [subTab, loadFeatures]);

  const sortedFeatures = useMemo(() => {
    const copy = [...features];
    if (featureSort === 'recent') {
      copy.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    } else {
      copy.sort(
        (a, b) =>
          b.votes - a.votes || new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
    }
    return copy;
  }, [features, featureSort]);

  const repoSlug = diagnostics?.repoSlug || DEFAULT_REPO;

  const anonymousSummary = useMemo(() => {
    const ver = diagnostics?.appVersion || appVersion;
    const osLabel =
      diagnostics?.platform === 'win32'
        ? `Windows (${diagnostics.arch}, ${diagnostics.osRelease})`
        : diagnostics?.platform || 'Windows';
    const modeLabel = currentMode === 'tv' ? 'Console TV' : 'Desktop';
    return `AXON v${ver} · ${osLabel} · ${gamesCount} jeux · ${modeLabel}`;
  }, [diagnostics, gamesCount, currentMode]);

  const buildBugMarkdown = () => {
    const cat = BUG_CATEGORIES.find((c) => c.id === bugCategory);
    const catLabel = isFr ? cat?.fr || 'Autre' : cat?.en || 'Other';
    const parts = [
      `### ${isFr ? 'Catégorie' : 'Category'}`,
      catLabel,
      '',
      `### ${isFr ? 'Description & étapes pour reproduire' : 'Description & steps to reproduce'}`,
      bugDetails.trim() || (isFr ? '_Décris ici ce qui s’est passé…_' : '_Describe what happened…_'),
    ];
    if (includeDiagnostics) {
      parts.push(
        '',
        `### ${isFr ? 'Informations système (anonymes)' : 'System information (anonymous)'}`,
        `- **AXON** : v${diagnostics?.appVersion || appVersion}`,
        `- **OS** : ${diagnostics?.platform === 'win32' ? `Windows ${diagnostics.osRelease} (${diagnostics.arch})` : diagnostics?.platform || 'Windows'}`,
        `- **Mode actif** : ${currentMode === 'tv' ? 'Console TV' : 'Desktop'}`,
        `- **Bibliothèque** : ${gamesCount} jeux détectés`
      );
    }
    return parts.join('\n');
  };

  const handleSubmitBugGitHub = () => {
    const title = bugTitle.trim();
    if (!title) {
      onShowToast(isFr ? 'Ajoute un titre pour décrire le bug.' : 'Please add a short bug title.');
      return;
    }
    komaSound.playConfirm();
    const cat = BUG_CATEGORIES.find((c) => c.id === bugCategory);
    const prefixedTitle = `[Bug] ${cat ? `(${isFr ? cat.fr : cat.en}) ` : ''}${title}`;
    const body = buildBugMarkdown();
    const url = `https://github.com/${repoSlug}/issues/new?labels=bug&title=${encodeURIComponent(
      prefixedTitle
    )}&body=${encodeURIComponent(body)}`;
    void openExternalUrl(url);
    onShowToast(
      isFr
        ? 'Rapport pré-rempli ouvert sur GitHub.'
        : 'Pre-filled bug report opened on GitHub.'
    );
  };

  const handleCopyBugReport = async () => {
    const title = bugTitle.trim() || (isFr ? 'Rapport de bug AXON' : 'AXON Bug Report');
    const fullText = `# ${title}\n\n${buildBugMarkdown()}`;
    try {
      await navigator.clipboard.writeText(fullText);
      komaSound.playConfirm();
      onShowToast(
        isFr ? 'Rapport copié dans le presse-papiers.' : 'Bug report copied to clipboard.'
      );
    } catch {
      onShowToast(isFr ? 'Impossible de copier automatiquement.' : 'Unable to copy automatically.');
    }
  };

  const handleSubmitIdeaGitHub = () => {
    const title = ideaTitle.trim();
    if (!title) {
      onShowToast(isFr ? 'Ajoute un titre à ton idée.' : 'Please enter a title for your idea.');
      return;
    }
    komaSound.playConfirm();
    const body = [
      `### ${isFr ? 'Fonctionnalité souhaitée' : 'Requested feature'}`,
      ideaDetails.trim() || (isFr ? '_Décris ton besoin ou ton idée…_' : '_Describe your idea…_'),
      '',
      `---`,
      `_${isFr ? 'Proposé depuis' : 'Submitted from'} AXON v${diagnostics?.appVersion || appVersion}_`,
    ].join('\n');
    const url = `https://github.com/${repoSlug}/issues/new?labels=enhancement&title=${encodeURIComponent(
      title
    )}&body=${encodeURIComponent(body)}`;
    void openExternalUrl(url);
    setIdeaTitle('');
    setIdeaDetails('');
    setShowIdeaForm(false);
    onShowToast(
      isFr
        ? 'Proposition pré-remplie ouverte sur GitHub.'
        : 'Pre-filled feature request opened on GitHub.'
    );
  };

  return (
    <div className="space-y-4">
      {/* Sub-navigation switcher: Idées & votes / Signaler un bug */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 rounded-[14px] bg-[#07080B]/65 p-1">
          <button
            type="button"
            onClick={() => {
              komaSound.playTabSwitch();
              setSubTab('features');
            }}
            className={`flex cursor-pointer items-center gap-2 rounded-[10px] px-3.5 py-2 text-xs font-semibold transition ${
              subTab === 'features'
                ? 'bg-white/95 text-[#07080B]'
                : 'text-white/60 hover:text-white'
            }`}
          >
            <LightbulbIcon size={14} />
            <span>{isFr ? 'Idées & votes' : 'Feature ideas'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              komaSound.playTabSwitch();
              setSubTab('bug');
            }}
            className={`flex cursor-pointer items-center gap-2 rounded-[10px] px-3.5 py-2 text-xs font-semibold transition ${
              subTab === 'bug'
                ? 'bg-white/95 text-[#07080B]'
                : 'text-white/60 hover:text-white'
            }`}
          >
            <BugIcon size={14} />
            <span>{isFr ? 'Signaler un bug' : 'Report a bug'}</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => void openExternalUrl(`https://github.com/${repoSlug}/issues`)}
          className="cursor-pointer text-[11px] font-medium text-white/45 transition hover:text-koma-accent"
        >
          {isFr ? 'Voir tout sur GitHub →' : 'View all on GitHub →'}
        </button>
      </div>

      {/* ======================== SUBTAB 1: COMMUNITY FEATURE IDEAS ======================== */}
      {subTab === 'features' && (
        <div className="space-y-3.5">
          {/* Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-[18px] bg-white/[0.035] px-4 py-3.5">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setFeatureSort('votes')}
                className={`cursor-pointer rounded-full px-3 py-1 text-xs font-semibold transition ${
                  featureSort === 'votes'
                    ? 'bg-white/[0.12] text-white'
                    : 'text-white/50 hover:bg-white/[0.05] hover:text-white/85'
                }`}
              >
                {isFr ? 'Les plus votées' : 'Most voted'}
              </button>
              <button
                type="button"
                onClick={() => setFeatureSort('recent')}
                className={`cursor-pointer rounded-full px-3 py-1 text-xs font-semibold transition ${
                  featureSort === 'recent'
                    ? 'bg-white/[0.12] text-white'
                    : 'text-white/50 hover:bg-white/[0.05] hover:text-white/85'
                }`}
              >
                {isFr ? 'Récentes' : 'Recent'}
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={featuresLoading}
                onClick={() => void loadFeatures(true)}
                title={isFr ? 'Actualiser' : 'Refresh'}
                className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-white/[0.06] text-white/70 transition hover:bg-white/[0.12] hover:text-white disabled:opacity-45"
              >
                <RefreshIcon size={13} className={featuresLoading ? 'animate-spin' : ''} />
              </button>
              <button
                type="button"
                onClick={() => {
                  komaSound.playTabSwitch();
                  setShowIdeaForm((v) => !v);
                }}
                className="flex h-8 cursor-pointer items-center gap-1.5 rounded-full bg-koma-accent px-3.5 text-xs font-bold text-[#07080B] transition hover:brightness-105"
              >
                <PlusIcon size={13} />
                <span>{isFr ? 'Proposer une idée' : 'Suggest a feature'}</span>
              </button>
            </div>
          </div>

          {/* Inline Propose Feature Composer */}
          {showIdeaForm && (
            <div className="space-y-3 rounded-[18px] bg-white/[0.045] p-5">
              <div>
                <div className="text-sm font-semibold text-white/95">
                  {isFr ? 'Proposer une fonctionnalité' : 'Suggest a new feature'}
                </div>
                <div className="mt-0.5 text-xs text-white/45">
                  {isFr
                    ? 'Ton idée apparaîtra ici dès sa publication sur GitHub afin que les autres joueurs puissent voter.'
                    : 'Your idea will appear here once posted on GitHub so other players can upvote it.'}
                </div>
              </div>

              <input
                type="text"
                value={ideaTitle}
                onChange={(e) => setIdeaTitle(e.target.value)}
                placeholder={
                  isFr
                    ? 'Ex. Support Discord Rich Presence, filtre par temps de jeu…'
                    : 'e.g. Discord Rich Presence support, playtime filter…'
                }
                maxLength={120}
                className="h-10 w-full rounded-[12px] bg-[#07080B]/65 px-3.5 text-xs font-medium text-white placeholder-white/30 outline-none focus:bg-[#07080B]"
              />

              <textarea
                rows={3}
                value={ideaDetails}
                onChange={(e) => setIdeaDetails(e.target.value)}
                placeholder={
                  isFr
                    ? 'Explique comment tu aimerais que ça fonctionne et pourquoi ce serait utile…'
                    : 'Describe how it should work and why it would be useful…'
                }
                maxLength={1500}
                className="w-full resize-none rounded-[12px] bg-[#07080B]/65 p-3.5 text-xs leading-relaxed text-white placeholder-white/30 outline-none focus:bg-[#07080B]"
              />

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowIdeaForm(false)}
                  className="h-9 cursor-pointer rounded-full bg-white/[0.06] px-4 text-xs font-medium text-white/70 transition hover:bg-white/[0.12] hover:text-white"
                >
                  {isFr ? 'Annuler' : 'Cancel'}
                </button>
                <button
                  type="button"
                  onClick={handleSubmitIdeaGitHub}
                  className="h-9 cursor-pointer rounded-full bg-white/95 px-4 text-xs font-bold text-[#07080B] transition hover:bg-white"
                >
                  {isFr ? 'Publier sur GitHub' : 'Post on GitHub'}
                </button>
              </div>
            </div>
          )}

          {/* Error banner */}
          {featuresError && (
            <div className="rounded-[14px] bg-rose-500/12 px-4 py-2.5 text-xs text-rose-200">
              {featuresError}
            </div>
          )}

          {/* Live Feature Ideas List */}
          {featuresLoading && features.length === 0 ? (
            <div className="space-y-2.5">
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className="h-[74px] animate-pulse rounded-[16px] bg-white/[0.03]"
                />
              ))}
            </div>
          ) : sortedFeatures.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-[20px] bg-white/[0.03] px-6 py-10 text-center">
              <div className="flex h-11 w-11 items-center justify-center rounded-full bg-koma-accent/15 text-koma-accent">
                <LightbulbIcon size={20} />
              </div>
              <div className="mt-3 text-sm font-semibold text-white/90">
                {isFr
                  ? 'Aucune idée proposée pour le moment'
                  : 'No feature requests yet'}
              </div>
              <p className="mt-1 max-w-[360px] text-xs leading-relaxed text-white/45">
                {isFr
                  ? 'Sois le premier à proposer une nouvelle fonctionnalité pour AXON : les joueurs pourront voter avec un 👍 sur GitHub et elle apparaîtra ici en direct.'
                  : 'Be the first to suggest a new feature for AXON — players can upvote with 👍 on GitHub and ideas appear live here.'}
              </p>
              <button
                type="button"
                onClick={() => setShowIdeaForm(true)}
                className="mt-4 flex h-9 cursor-pointer items-center gap-1.5 rounded-full bg-white/95 px-4 text-xs font-bold text-[#07080B] transition hover:bg-white"
              >
                <PlusIcon size={13} />
                <span>{isFr ? 'Proposer la première idée' : 'Suggest the first idea'}</span>
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {sortedFeatures.map((item) => (
                <div
                  key={item.id}
                  className="flex items-start gap-3.5 rounded-[16px] bg-white/[0.035] p-4 transition hover:bg-white/[0.055]"
                >
                  {/* Upvote Pill */}
                  <button
                    type="button"
                    onClick={() => {
                      komaSound.playConfirm();
                      void openExternalUrl(item.url);
                    }}
                    title={isFr ? 'Voter 👍 sur GitHub' : 'Upvote 👍 on GitHub'}
                    className="flex min-w-[52px] shrink-0 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-[12px] bg-white/[0.06] px-2.5 py-2 text-white/85 transition hover:bg-koma-accent hover:text-[#07080B]"
                  >
                    <ThumbUpIcon size={13} />
                    <span className="text-xs font-bold tabular-nums">{item.votes}</span>
                  </button>

                  {/* Content */}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void openExternalUrl(item.url)}
                        className="cursor-pointer text-left text-sm font-semibold text-white/95 transition hover:text-koma-accent"
                      >
                        {item.title}
                      </button>
                      {item.status === 'in-progress' && (
                        <span className="rounded-full bg-[#4ADE80]/15 px-2.5 py-0.5 text-[10px] font-semibold text-[#4ADE80]">
                          {isFr ? 'En cours' : 'In progress'}
                        </span>
                      )}
                      {item.status === 'planned' && (
                        <span className="rounded-full bg-koma-accent/20 px-2.5 py-0.5 text-[10px] font-semibold text-koma-accent">
                          {isFr ? 'Prévu' : 'Planned'}
                        </span>
                      )}
                    </div>

                    {item.body && (
                      <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-white/50">
                        {item.body}
                      </p>
                    )}

                    <div className="mt-2 flex items-center gap-3 text-[11px] text-white/35">
                      <span>#{item.number}</span>
                      <span>par {item.author}</span>
                      {item.comments > 0 && (
                        <span>
                          {item.comments}{' '}
                          {isFr
                            ? item.comments > 1
                              ? 'commentaires'
                              : 'commentaire'
                            : item.comments > 1
                              ? 'comments'
                              : 'comment'}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ======================== SUBTAB 2: BUG REPORT ======================== */}
      {subTab === 'bug' && (
        <div className="space-y-4 rounded-[18px] bg-white/[0.035] p-5">
          <div>
            <div className="text-sm font-semibold text-white/95">
              {isFr ? 'Signaler un problème' : 'Report an issue'}
            </div>
            <div className="mt-0.5 text-xs text-white/45">
              {isFr
                ? 'Décris le bug rencontré : ton rapport sera pré-rempli sur GitHub (ou copiable si tu n’as pas de compte).'
                : 'Describe what went wrong — your report will open pre-filled on GitHub (or can be copied directly).'}
            </div>
          </div>

          {/* Category Pills */}
          <div>
            <div className="mb-2 text-[11px] font-semibold text-white/45">
              {isFr ? 'Catégorie' : 'Category'}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {BUG_CATEGORIES.map((cat) => {
                const active = bugCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setBugCategory(cat.id)}
                    className={`cursor-pointer rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                      active
                        ? 'bg-white/95 text-[#07080B]'
                        : 'bg-white/[0.05] text-white/60 hover:bg-white/[0.1] hover:text-white'
                    }`}
                  >
                    {isFr ? cat.fr : cat.en}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Title */}
          <div>
            <label className="mb-1.5 block text-[11px] font-semibold text-white/45">
              {isFr ? 'Titre du bug' : 'Bug title'}
            </label>
            <input
              type="text"
              value={bugTitle}
              onChange={(e) => setBugTitle(e.target.value)}
              placeholder={
                isFr
                  ? 'Ex. Le jeu ne se lance pas depuis la fiche détail…'
                  : 'e.g. Game does not launch from detail view…'
              }
              maxLength={120}
              className="h-10 w-full rounded-[12px] bg-[#07080B]/65 px-3.5 text-xs font-medium text-white placeholder-white/30 outline-none focus:bg-[#07080B]"
            />
          </div>

          {/* Description */}
          <div>
            <label className="mb-1.5 block text-[11px] font-semibold text-white/45">
              {isFr ? 'Description & étapes pour reproduire' : 'Description & steps to reproduce'}
            </label>
            <textarea
              rows={4}
              value={bugDetails}
              onChange={(e) => setBugDetails(e.target.value)}
              placeholder={
                isFr
                  ? '1. Ce que tu as fait\n2. Ce qui s’est passé\n3. Ce que tu attendais'
                  : '1. What you did\n2. What happened\n3. What you expected'
              }
              maxLength={2500}
              className="w-full resize-none rounded-[12px] bg-[#07080B]/65 p-3.5 text-xs leading-relaxed text-white placeholder-white/30 outline-none focus:bg-[#07080B]"
            />
          </div>

          {/* Anonymous diagnostics toggle */}
          <div className="flex items-center justify-between gap-4 rounded-[14px] bg-[#07080B]/45 px-4 py-3">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-white/90">
                {isFr
                  ? 'Inclure les infos système anonymes'
                  : 'Include anonymous system info'}
              </div>
              <div className="mt-0.5 truncate text-[11px] text-white/45">
                {anonymousSummary}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIncludeDiagnostics((v) => !v)}
              className={`relative h-6 w-11 shrink-0 cursor-pointer rounded-full transition-colors ${
                includeDiagnostics ? 'bg-koma-accent' : 'bg-white/[0.12]'
              }`}
            >
              <span
                className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-[#07080B] transition-transform ${
                  includeDiagnostics ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {/* Actions */}
          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => void handleCopyBugReport()}
              className="h-9 cursor-pointer rounded-full bg-white/[0.07] px-4 text-xs font-semibold text-white/85 transition hover:bg-white/[0.14] hover:text-white"
            >
              {isFr ? 'Copier le rapport' : 'Copy report'}
            </button>
            <button
              type="button"
              onClick={handleSubmitBugGitHub}
              className="h-9 cursor-pointer rounded-full bg-koma-accent px-5 text-xs font-bold text-[#07080B] transition hover:brightness-105"
            >
              {isFr ? 'Envoyer sur GitHub' : 'Submit on GitHub'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
