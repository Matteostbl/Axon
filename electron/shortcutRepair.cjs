const path = require('node:path').win32;

function repairShortcuts({shell, fs, paths, exe}) {
  const key = value => path.normalize(value || '').toLowerCase();
  const links = [paths.desktopLnk, paths.startMenuLnk, path.join(paths.taskbarDir, 'AXON.lnk')];
  for (const link of links) {
    try {
      if (!fs.existsSync(link) || fs.lstatSync(link).isSymbolicLink()) continue;
      const old = shell.readShortcutLink(link);
      if (old.appUserModelId && old.appUserModelId !== 'app.axon.launcher') continue;
      const same = key(old.target) === key(exe);
      const legacy = /\\(?:koma|axon)\\release\\win-unpacked\\axon\.exe$/i.test(key(old.target));
      if (!same && !(legacy && !fs.existsSync(old.target))) continue;
      const brokenIcon = /\\app\.asar\\build\\icon\.ico$/i.test(key(old.icon)) ||
        (old.icon && key(old.icon) !== key(exe) && !fs.existsSync(old.icon));
      if (same && !brokenIcon) continue;
      // Update in place, keeping arguments and the user's existing pin.
      const options = {icon:exe, iconIndex:0, appUserModelId:'app.axon.launcher'};
      if (!same) Object.assign(options, {target:exe, cwd:path.dirname(exe)});
      shell.writeShortcutLink(link, 'update', options);
    } catch {
      // A locked or unreadable shortcut must not prevent startup.
    }
  }
}
module.exports = {repairShortcuts};
