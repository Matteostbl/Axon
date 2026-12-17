const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const ts=require('typescript');
const pkg=require('../package.json');

function version(argv) {
  const window={};
  if(argv) {
    const contextBridge={exposeInMainWorld(key,api){window[key]=api;}};
    vm.runInNewContext(fs.readFileSync(require.resolve('../electron/preload.cjs'),'utf8'), {
      process:{argv}, require:()=>({contextBridge,ipcRenderer:{invoke(){throw Error('offline');}}}),
    });
  }
  const output={};
  const source=fs.readFileSync(require.resolve('../src/services/appVersion.ts'),'utf8');
  const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
  vm.runInNewContext(js,{window,exports:output,require:()=>pkg});
  return output.appVersion;
}
test('the installed version is available without an updater or IPC request',()=>{
  assert.equal(version(['AXON.exe','--axon-version=2.4.7']), '2.4.7');
  assert.equal(version(['--axon-version=1.1.0','--axon-version=2.0.0-studio']), '2.0.0-studio');
});
test('web previews and older preloads use the package version',()=>{
  assert.equal(version(),pkg.version);
  assert.equal(version([]),pkg.version);
});
