const {test}=require('node:test');
const assert=require('node:assert/strict');
const {WrappedStore}=require('../electron/wrappedStore.cjs');
const {riotScanRoot}=require('../electron/pcScanner.cjs');
const {withoutRiotChannel}=require('../src/services/riotCache.ts');

function fixture(){
  const store=new WrappedStore(__dirname);
  store.save=()=>true;
  function play(id,date,seconds){
    const start=new Date(date).getTime();
    store.recordPlaySlice({sessionId:id,gameId:id,title:id,sessionStartedAt:start,
      sliceStartMs:start,sliceEndMs:start+seconds*1000,sessionTotalSeconds:seconds});
  }
  play('today','2026-03-31T09:00:00',600);
  play('first','2026-03-25T10:00:00',1200);
  play('month','2026-03-02T15:00:00',1800);
  play('year','2026-03-01T22:00:00',2400);
  play('old','2025-12-01T08:00:00',3600);
  const stats=(p,y=2026)=>store.getStats(p,y,new Date('2026-03-31T11:00:00'));
  return {play,stats};
}
test('each tab scopes totals, records, sessions and charts to its local calendar dates',()=>{
  const {stats}=fixture();
  for(const [p,n,total,record] of [['week',2,1800,'first'],['month',3,3600,'month'],['year',4,6000,'year'],['alltime',5,9600,'old']]){
    const {report:r,recentSessions,last7Days,last30Days}=stats(p);
    assert.deepEqual([r.totalSeconds,r.totalSessions,r.activeDays,r.topGames.length,recentSessions.length],[total,n,n,n,n]);
    assert.equal(r.longestSession.gameId,record);
    assert.equal(r.topGames[0].gameId,record);
    for(const bins of [r.hourlyProfile,r.weekdayBreakdown])assert.equal(bins.reduce((a,b)=>a+b),total);
    assert.equal(last7Days[0].dateKey,'2026-03-25');
    assert.equal(last30Days[0].dateKey,'2026-03-02');
  }
  assert.equal(stats('year',2025).recentSessions[0].gameId,'old');
  assert.equal(stats('year',2024).report.totalSeconds,0);
  assert.equal(stats('year',2024).report.longestSession,null);
});
test('sessions crossing midnight are clipped at the start of the selected period',()=>{
  const {play,stats}=fixture();
  play('overnight','2026-03-24T23:30:00',3600);
  const {report,recentSessions}=stats('week');
  assert.equal(report.totalSeconds,3600);
  assert.equal(recentSessions.find(x=>x.gameId==='overnight').durationSeconds,1800);
  assert.equal(report.hourlyProfile[23],0);
  assert.equal(report.hourlyProfile[0],1800);
});
test('TFT Live is a channel, not a game, on disk and in cached libraries',()=>{
  assert.equal(riotScanRoot('C:/Games/Riot Games/Teamfight Tactics/Live/'),'C:/Games/Riot Games'.replaceAll('/',String.fromCharCode(92)));
  assert.equal(riotScanRoot('C:/Games/Riot Games/League of Legends/'),riotScanRoot('C:/Games/Riot Games/Teamfight Tactics/live'));
  const fake={id:'riot-live',platform:'riot',source:'scanned',executablePath:'C:/Games/Riot Games/Teamfight Tactics/Live/TFTClient.exe'};
  const tft={...fake,id:'riot-teamfight-tactics',customCoverUrl:'custom'};
  const shell={id:'steam-326460',title:'ShellShock Live'};
  const manual={...fake,source:'manual'};
  assert.deepEqual(withoutRiotChannel({games:[fake,tft,shell,manual]}).games,[tft,shell,manual]);
});
