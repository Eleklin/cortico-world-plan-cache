import {mkdtempSync,readFileSync,mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {spawnSync,execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
const sandbox=mkdtempSync(join(tmpdir(),'world-install-'));
const dir=join(sandbox,'extensions');
process.env.CORTICO_HOME=join(sandbox,'home');
process.env.CORTICO_EXTENSIONS_DIR=dir;
process.env.COOPANION_VERSION=JSON.parse(readFileSync(resolve('package.json'))).version;
const {ExtensionManager,loadExtensions}=await import(pathToFileURL(resolve('build/cortico/src/extensions.ts')));
const set=await loadExtensions(sandbox);
assert.equal(set.dir,dir);
const pnpm=resolve('node_modules/pnpm/bin/pnpm.cjs');
let added;
const manager=new ExtensionManager(sandbox,set,{
  async run(args,cwd){
    assert.equal(cwd,dir);
    const result=spawnSync(process.execPath,[pnpm,...args],{
      cwd,encoding:'utf8',env:{...process.env,PNPM_HOME:join(sandbox,'pnpm'),CI:'true',npm_config_offline:'true',npm_config_ignore_scripts:'true'},timeout:30000
    });
    return {code:result.status,output:result.stdout+result.stderr};
  },
  async addWorld(world){added=world}
});
const source=join(sandbox,'cortico-world-plan-cache');
const manifest=JSON.parse(readFileSync(new URL('package.json',import.meta.url)));
mkdirSync(source);
execFileSync('tar',['-xzf',join(import.meta.dirname,`${manifest.name}-${manifest.version}.tgz`),'--strip-components','1','-C',source]);
const result=await manager.install({path:source});
assert.equal(result.restartRequired,false,result.output);
assert.equal(added.id,'plan-cache');
assert.equal(added.defaults().enabled,false);
assert.equal(set.webUiAssets.length,1);
assert(set.webUiAssets[0].cssBytes.length>0);
const pkg=JSON.parse(readFileSync(join(source,'package.json')));
const icon=manager.icon(pkg.name);
assert.equal(icon?.type,'image/png');
const bytes=readFileSync(icon.file);
assert(bytes.length<=512*1024);
assert.deepEqual(bytes,readFileSync(new URL('icon.png',import.meta.url)));
console.log('PASS: installed icon matches the release artwork');
assert(JSON.parse(readFileSync(join(dir,'package.json'))).dependencies[pkg.name]);
console.log('PASS: ExtensionManager + offline pnpm, installed inactive, WebUI JS and CSS served');
await manager.uninstall(pkg.name);
assert(!JSON.parse(readFileSync(join(dir,'package.json'))).dependencies?.[pkg.name]);
const next=await loadExtensions(sandbox);
assert(!next.worlds.some(w=>w.id===added.id));
console.log('PASS: isolated uninstall and reload');
await manager.close();
