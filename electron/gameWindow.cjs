const path = require('node:path');
let api;
function win32() {
  if (api) return api;
  const k = require('koffi');
  const u = k.load('user32.dll'), kernel = k.load('kernel32.dll');
  const callback = k.proto('int __stdcall AxonWindowProc(void *hwnd, intptr_t param)');
  const enumerate = u.func('int __stdcall EnumWindows(AxonWindowProc *cb, intptr_t param)');
  const visible = u.func('int __stdcall IsWindowVisible(void *hwnd)');
  const owner = u.func('uint32_t __stdcall GetWindowThreadProcessId(void *hwnd, _Out_ uint32_t *pid)');
  const post = u.func('int __stdcall PostMessageW(void *hwnd, uint32_t msg, uintptr_t wp, intptr_t lp)');
  const open = kernel.func('void * __stdcall OpenProcess(uint32_t access, int inherit, uint32_t pid)');
  const query = kernel.func('int __stdcall QueryFullProcessImageNameW(void *p, uint32_t flags, void *buf, _Inout_ uint32_t *size)');
  const close = kernel.func('int __stdcall CloseHandle(void *p)');
  function image(pid) {
    const p = open(0x1000, 0, pid);
    if (!p) return '';
    try {
      const buf = Buffer.alloc(65536), len = [32768];
      return query(p, 0, buf, len) ? buf.toString('utf16le', 0, len[0]*2) : '';
    } finally { close(p); }
  }
  function windows() {
    const rows = [];
    const ok = enumerate((hwnd) => {
      const pid = [0];
      if (visible(hwnd) && owner(hwnd, pid) && pid[0]) rows.push({hwnd, pid:pid[0]});
      return 1;
    }, 0);
    return ok ? rows : null;
  }
  api = {image, windows, request(hwnd,pid) {
    const current = [0];
    return !!(owner(hwnd,current) && current[0] === pid && post(hwnd,0x10,0,0));
  }};
  return api;
}
function visiblePids() {
  try {
    const rows=win32().windows();
    return rows?.length ? new Set(rows.map(w=>w.pid)) : null;
  } catch { return null; }
}
// Query only the executable path of a visible window, never its title or command line.
function processImage(pid) {
  try { return win32().image(pid); } catch { return ''; }
}
function closeGame(game, session, getApi=win32) {
  if (!game || !session?.pid || session.pid === process.pid || session.misses) return false;
  const name = session.processName.toLowerCase();
  if (!name.endsWith('.exe') || /^(relinker|leagueclient.*|tftclient|launcher|explorer|axon|steam|riotclient.*|epicgameslauncher|cmd|powershell|electron)\.exe$/.test(name)) return false;
  try {
    const native = getApi();
    const file = path.normalize(native.image(session.pid)).toLowerCase();
    if (!path.isAbsolute(file) || path.basename(file) !== name ||
        file.startsWith((process.env.SystemRoot || 'C:\\Windows').toLowerCase()+path.sep)) return false;
    const exact = file === game.exePath;
    const inside = game.installDir && game.installDir.length > 4 && file.startsWith(game.installDir);
    if (!exact && !(inside && (game.aliases.includes(name) || name === game.customProc)) &&
        !(game.aliases.includes(name) && !game.installDir)) return false;
    const candidates = native.windows()?.filter(w=>w.pid===session.pid);
    if (!candidates?.length) return false;
    return native.request(candidates[0].hwnd,session.pid);
  } catch { return false; }
}
module.exports = {visiblePids,processImage,closeGame};
