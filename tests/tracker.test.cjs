const {test} = require('node:test');
const assert = require('node:assert/strict');
const {PlaytimeTracker} = require('../electron/playtimeTracker.cjs');
function setup() {
  const ui = [];
  const t = new PlaytimeTracker({userDataDir: __dirname, onStateChange(state) {
    if (t.uiVisible) ui.push(state.sessions.map(s => s.gameId));
  }});
  t.syncGames([
    {id:'a',title:'Elden Ring'}, {id:'b',title:'Overwatch'},
    {id:'lol',title:'League of Legends',executablePath:'LeagueClient.exe'},
    {id:'tft',title:'Teamfight Tactics',executablePath:'TFTClient.exe'},
  ]);
  const snap = (...names) => t.handleSnapshot(names.map(name=>name+'.exe|'));
  return {t,ui,snap};
}
test('restoring from tray clears a completed game',()=>{
  const {t,ui,snap}=setup();
  snap('eldenring'); t.setUiVisible(false); snap(); snap();
  assert.deepEqual(ui.at(-1),['a']);
  t.setUiVisible(true); assert.deepEqual(ui.at(-1),[]);
  const count=ui.length; t.setUiVisible(true); assert.equal(ui.length,count);
});
test('a transient miss does not end a session or change its start',()=>{
  const {t,snap}=setup(); snap('eldenring');
  const start=t.getState().startedAt; snap(); snap('eldenring');snap();
  assert.equal(t.getState().startedAt,start);assert.equal(t.getState().confirmed,true);
  snap();assert.equal(t.getState().confirmed,false);
});
test('LoL lobby stays open after a match',()=>{
  const {t,snap}=setup();snap('LeagueClient','LeagueClientUx','TFTClient');
  assert.equal(t.getState().sessions.length,0);
  snap('LeagueClient','League of Legends');assert.equal(t.getState().activeGameId,'lol');
  snap('LeagueClient');snap('LeagueClient');assert.equal(t.getState().sessions.length,0);
});
test('another game stays live while the first one closes',()=>{
  const {t,ui,snap}=setup();snap('eldenring','Overwatch');t.setUiVisible(false);
  snap('Overwatch');snap('Overwatch');t.setUiVisible(true);
  assert.deepEqual(ui.at(-1),['b']);
});
test('a cancelled launch in tray cannot leave a stale indicator',()=>{
  const {t,ui}=setup();t.notifyLaunch('a');t.setUiVisible(false);t.stopTracking('a');
  t.setUiVisible(true);assert.deepEqual(ui.at(-1),[]);
});
const {closeGame}=require('../electron/gameWindow.cjs');
const file=String.raw`C:\Games\Astro Bot\AstroBotPC\AstroHybrid.exe`;
function astro() {
  const {t}=setup();
  t.syncGames([{id:'astro',title:'Astro Bot',executablePath:file}]);
  const snap=(pid,visible)=>t.handleSnapshot(['AstroHybrid.exe|'],new Map([['astrohybrid.exe',pid]]),new Set(visible?[pid]:[]));
  return {t,snap};
}
test('a leftover Astro process with no window does not keep counting',()=>{
  const {t,snap}=astro();snap(751,false);assert.equal(t.getState().confirmed,false);
  snap(751,true);assert.equal(t.getState().confirmed,true);
  snap(751,false);snap(751,false);assert.equal(t.getState().confirmed,false);
});
test('stop ignores the same instance and allows a new launch',()=>{
  const {t,snap}=astro();snap(process.pid,true);
  t.closeAndStop('astro');snap(process.pid,true);
  assert.equal(t.getState().confirmed,false);
  snap(process.pid+1,true);assert.equal(t.getState().confirmed,true);
});
test('close only addresses the verified game window',()=>{
  const {t,snap}=astro();snap(751,true);
  const target=t.activeSessions.get('astro');
  const sent=[];
  const native={image:()=>file,windows:()=>[{pid:31,hwnd:10},{pid:751,hwnd:42}],request:(...args)=>{sent.push(args);return true;}};
  assert.equal(closeGame(t.games[0],target,()=>native),true);
  native.image=()=>file.replace('Games','Other');
  assert.equal(closeGame(t.games[0],target,()=>native),false);
  assert.equal(closeGame(t.games[0],{...target,pid:0},()=>native),false);
  assert.deepEqual(sent,[[42,751]]);
});

test('Riot acknowledges only a requested League launch, without starting playtime',()=>{
  for (const client of ['RiotClientServices','RIOTCLIENTUX','LeagueClient','LeagueClientUx']) {
    const {t,snap,ui}=setup();
    snap(client);
    assert.deepEqual(t.getState().sessions,[]);
    t.notifyLaunch('lol');
    snap('RiotClientCrashHandler');
    assert.equal(t.getState().pendingLaunch,true);
    snap(client);
    assert.deepEqual(ui.at(-1),[]);
    assert.equal(t.activeSessions.size,0);
    snap(client,'League of Legends');
    assert.equal(t.getState().confirmed,true);
    snap(client);snap(client);
    assert.deepEqual(t.getState().sessions,[]);
  }
});
test('a direct League match starts when detected, excluding launcher time',ctx=>{
  ctx.mock.timers.enable({apis:['Date','setTimeout'],now:100000});
  const {t,snap}=setup();
  t.notifyLaunch('lol');
  ctx.mock.timers.tick(10000);
  snap('RiotClientServices','League of Legends');
  assert.equal(t.getState().startedAt,110000);
  ctx.mock.timers.tick(11000);
  assert.equal(t.getState().confirmed,true);
});
test('failed process scans cannot leave League pending or cancel a retry',ctx=>{
  ctx.mock.timers.enable({apis:['setTimeout']});
  const {t}=setup();
  t.notifyLaunch('lol');
  ctx.mock.timers.tick(9000);
  t.notifyLaunch('lol');
  ctx.mock.timers.tick(11000);
  assert.equal(t.getState().pendingLaunch,true);
  ctx.mock.timers.tick(9000);
  assert.deepEqual(t.getState().sessions,[]);
});
test('Riot does not clear a TFT launch or steal its match',()=>{
  const {t,snap}=setup();
  t.notifyLaunch('tft');
  snap('RiotClientServices','LeagueClient');
  assert.equal(t.getState().pendingLaunch,true);
  snap('League of Legends','LeagueClient');
  assert.equal(t.getState().activeGameId,'tft');
});

function taskList(t, rows, visible = true) {
  const csv = rows.map(([name,pid]) => '"' + name + '","' + pid + '","Console","1","42 K"').join('\r\n');
  t.handleTaskList(csv, () => visible ? new Set(rows.map(r => r[1])) : null,
    pid => rows.find(r => r[1] === pid)[2] || '');
}
test('direct launches of installed games do not require a launch event or a readable image path',()=>{
  const {t}=setup();
  t.syncGames([
    {id:'sw',title:'STAR WARS - Galactic Racer', executablePath:'Launcher.exe'},
    {id:'tft',title:'Teamfight Tactics',executablePath:'TFTClient.exe'},
    {id:'lol',title:'League of Legends'},
    {id:'fc',title:'EA SPORTS FC 27'},
  ]);
  taskList(t,[['Launcher.exe',51],['TFTClient.exe',52]],false);
  assert.equal(t.activeSessions.size,0);
  taskList(t,[['SWGR-Win64-Shipping.exe',53],['TFTClient-Win64-Shipping.exe',54],['FC27_Trial.exe',55]],false);
  assert.deepEqual([...t.activeSessions.keys()],['sw','tft','fc']);
  taskList(t,[['TFTClient.exe',52]]);
  taskList(t,[['TFTClient.exe',52]]);
  assert.equal(t.activeSessions.size,0);
});
test('visible manual games use their exact path and nested game binaries, never sibling helpers',()=>{
  const {t}=setup();
  t.syncGames([
    {id:'one',source:'manual',executablePath:'C:/Games/One/Game.exe'},
    {id:'two',source:'manual',executablePath:'C:/Games/Two/Game.exe'}
  ]);
  taskList(t,[['Game.exe',61,'C:/Games/TwoMore/Game.exe'],['CrashReportClient.exe',62,'C:/Games/One/bin/CrashReportClient.exe']]);
  assert.equal(t.activeSessions.size,0);
  taskList(t,[['Game.exe',63,'C:/Games/Two/Game.exe'],['Actual.exe',64,'C:/Games/One/bin/Actual.exe']]);
  assert.deepEqual([...t.activeSessions.keys()],['one','two']);
  assert.equal(t.activeSessions.get('one').pid,64);
  assert.equal(t.activeSessions.get('two').pid,63);
});
test('same-name games from different folders never produce an unsafe stop target',()=>{
  const {t}=setup();
  t.syncGames([{id:'one',executablePath:'C:/Games/One/Game.exe'}]);
  taskList(t,[['Game.exe',71,'C:/Games/Other/Game.exe'],['Game.exe',72,'C:/Games/One/Game.exe']]);
  assert.equal(t.activeSessions.get('one').pid,0);
  assert.equal(t.closeAndStop('one'),false);
});
