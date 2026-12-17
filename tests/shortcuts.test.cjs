const {test} = require('node:test');
const assert = require('node:assert/strict');
const {repairShortcuts} = require('../electron/shortcutRepair.cjs');
const exe='C:\\Program Files\\AXON\\AXON.exe';
const paths={desktopLnk:'desktop',startMenuLnk:'start',taskbarDir:'pins'};
const pin='pins\\AXON.lnk';
function run(links) {
  const calls=[];
  const shell={
    readShortcutLink:link=>links[link],
    writeShortcutLink(link,mode,props) {
      assert.equal(mode,'update');
      Object.assign(links[link],props);
      calls.push(link);
    }
  };
  const fs={existsSync:f=>f===exe || !!links[f],lstatSync:()=>({isSymbolicLink:()=>false})};
  repairShortcuts({shell,fs,paths,exe});
  return calls;
}
test('repair the old KOMA pin and ASAR icon once, preserving arguments',()=>{
  const links={
    [pin]:{target:'C:\\scratch\\koma\\release\\win-unpacked\\AXON.exe',args:'--minimized'},
    start:{target:exe,icon:'C:\\Program Files\\AXON\\resources\\app.asar\\build\\icon.ico'}
  };
  assert.deepEqual(run(links),['start',pin]);
  assert.equal(links[pin].target,exe);
  assert.equal(links[pin].args,'--minimized');
  assert.equal(links[pin].cwd,'C:\\Program Files\\AXON');
  assert.equal(links.start.icon,exe);
  assert.deepEqual(run(links),[]);
});
test('leave other apps, valid shortcuts and absent pins alone',()=>{
  assert.deepEqual(run({start:{target:'D:\\Another\\AXON.exe'},desktop:{target:exe,icon:exe}}),[]);
  assert.deepEqual(run({start:{target:exe,icon:'bad.ico',appUserModelId:'other'}}),[]);
});
