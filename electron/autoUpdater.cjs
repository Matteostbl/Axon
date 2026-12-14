const fs = require('node:fs');
const path = require('node:path');

const PLACEHOLDER_OWNERS = new Set(['', 'YOUR_GITHUB_USERNAME', 'TON-PSEUDO-GITHUB']);

function readPublishConfig() {
  try {
    const pkgPath = path.join(__dirname, '..', 'package.json');
    if (!fs.existsSync(pkgPath)) return { owner: 'Matteostbl', repo: 'Axon', version: '1.0.0' };
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    const pub = Array.isArray(pkg?.build?.publish)
      ? pkg.build.publish[0]
      : pkg?.build?.publish || {};
    return {
      owner: String(pub?.owner || 'Matteostbl').trim(),
      repo: String(pub?.repo || 'Axon').trim(),
      version: String(pkg?.version || '1.0.0').trim(),
    };
  } catch {
    return { owner: 'Matteostbl', repo: 'Axon', version: '1.0.0' };
  }
}

class KomaAutoUpdater {
  constructor({ app, onStatusChange, onBeforeInstall }) {
    this.app = app;
    this.onStatusChange = onStatusChange || (() => {});
    this.onBeforeInstall = onBeforeInstall || (() => {});

    const cfg = readPublishConfig();
    this.owner = cfg.owner;
    this.repo = cfg.repo;
    this.currentVersion = (app && typeof app.getVersion === 'function' ? app.getVersion() : '') || cfg.version;
    this.configured = Boolean(this.owner && !PLACEHOLDER_OWNERS.has(this.owner) && this.repo);
    this.updater = null;
    this.startupTimer = null;

    this.state = {
      status: this.configured ? 'idle' : 'not-configured',
      configured: this.configured,
      currentVersion: this.currentVersion,
      availableVersion: null,
      releaseName: null,
      releaseNotes: null,
      percent: 0,
      bytesPerSecond: 0,
      transferred: 0,
      total: 0,
      repoSlug: this.configured ? `${this.owner}/${this.repo}` : null,
      lastCheckedAt: null,
      error: null,
    };

    this.initUpdater();
  }

  emit(patch) {
    this.state = { ...this.state, ...patch };
    this.onStatusChange(this.state);
  }

  getState() {
    return this.state;
  }

  initUpdater() {
    try {
      const { autoUpdater } = require('electron-updater');
      this.updater = autoUpdater;
      this.updater.autoDownload = false;
      this.updater.autoInstallOnAppQuit = true;
      this.updater.allowPrerelease = false;

      if (this.configured) {
        this.updater.setFeedURL({
          provider: 'github',
          owner: this.owner,
          repo: this.repo,
          releaseType: 'release',
        });
      }

      this.updater.on('checking-for-update', () => {
        this.emit({ status: 'checking', error: null });
      });

      this.updater.on('update-available', (info) => {
        const notes =
          typeof info?.releaseNotes === 'string'
            ? info.releaseNotes
            : Array.isArray(info?.releaseNotes)
              ? info.releaseNotes.map((n) => n?.note || '').filter(Boolean).join('\n')
              : null;
        this.emit({
          status: 'available',
          availableVersion: info?.version || null,
          releaseName: info?.releaseName || null,
          releaseNotes: notes,
          lastCheckedAt: new Date().toISOString(),
          error: null,
        });
      });

      this.updater.on('update-not-available', () => {
        this.emit({
          status: 'up-to-date',
          availableVersion: null,
          percent: 0,
          lastCheckedAt: new Date().toISOString(),
          error: null,
        });
      });

      this.updater.on('download-progress', (p) => {
        this.emit({
          status: 'downloading',
          percent: Math.round((p?.percent || 0) * 10) / 10,
          bytesPerSecond: p?.bytesPerSecond || 0,
          transferred: p?.transferred || 0,
          total: p?.total || 0,
          error: null,
        });
      });

      this.updater.on('update-downloaded', (info) => {
        this.emit({
          status: 'downloaded',
          availableVersion: info?.version || this.state.availableVersion,
          percent: 100,
          error: null,
        });
      });

      this.updater.on('error', (err) => {
        const msg = err instanceof Error ? err.message : String(err || 'Erreur de mise à jour');
        // Keep silent if running unpackaged locally without app-update.yml
        if (/ENOENT.*app-update\.yml/i.test(msg)) {
          this.emit({
            status: this.configured ? 'up-to-date' : 'not-configured',
            error: null,
          });
          return;
        }
        this.emit({
          status: 'error',
          error: msg.slice(0, 220),
          lastCheckedAt: new Date().toISOString(),
        });
      });
    } catch {
      this.updater = null;
    }
  }

  scheduleStartupCheck(delayMs = 12_000) {
    if (!this.configured || !this.app?.isPackaged || !this.updater) return;
    if (this.startupTimer) clearTimeout(this.startupTimer);
    this.startupTimer = setTimeout(() => {
      void this.checkForUpdates(true);
    }, delayMs);
  }

  async checkForUpdates(silent = false) {
    if (!this.configured) {
      this.emit({
        status: 'not-configured',
        error: null,
        lastCheckedAt: new Date().toISOString(),
      });
      return this.state;
    }
    if (!this.updater) {
      this.emit({ status: 'error', error: 'Module electron-updater indisponible.' });
      return this.state;
    }
    if (!this.app?.isPackaged) {
      if (!silent) {
        this.emit({
          status: 'up-to-date',
          lastCheckedAt: new Date().toISOString(),
          error: null,
        });
      }
      return this.state;
    }
    try {
      await this.updater.checkForUpdates();
    } catch (err) {
      if (!silent) {
        this.emit({
          status: 'error',
          error: err instanceof Error ? err.message : 'Impossible de vérifier les mises à jour.',
          lastCheckedAt: new Date().toISOString(),
        });
      }
    }
    return this.state;
  }

  async downloadUpdate() {
    if (!this.configured || !this.updater) return { ok: false, state: this.state };
    try {
      this.emit({ status: 'downloading', percent: 0, error: null });
      await this.updater.downloadUpdate();
      return { ok: true, state: this.state };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Échec du téléchargement.';
      this.emit({ status: 'error', error: msg });
      return { ok: false, error: msg, state: this.state };
    }
  }

  quitAndInstall() {
    if (!this.updater || this.state.status !== 'downloaded') return false;
    try {
      this.onBeforeInstall();
      setImmediate(() => {
        this.updater.quitAndInstall(false, true);
      });
      return true;
    } catch {
      return false;
    }
  }

  dispose() {
    if (this.startupTimer) {
      clearTimeout(this.startupTimer);
      this.startupTimer = null;
    }
  }
}

module.exports = { KomaAutoUpdater };
