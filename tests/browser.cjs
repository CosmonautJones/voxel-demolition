// Run with node tests/browser.cjs [suite ...] and Playwright + three on NODE_PATH.
// No external server, account or network access required.
const {chromium}=require('playwright');
const path=require('node:path'),fs=require('node:fs');
const root=path.resolve(__dirname,'..');
const three=path.resolve(path.dirname(require.resolve('three')),'..');
const suites=['slice','incline','aim','rift','moving','cascade','storm','rail','continuity','flight','resilience','layout','district','cosmos','atlas','solar','impact','universe','perigee','orbitplay','basins','meteor','cataclysm'];
async function run(){
  const selected=process.argv.slice(2);
  for(const name of selected)if(!suites.includes(name))throw Error('Unknown suite '+name);
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,
    args:process.platform==='win32'?['--enable-gpu','--use-angle=d3d11']:['--enable-unsafe-swiftshader']});
  try{
    for(const name of selected.length?selected:suites){
      const context=await browser.newContext({hasTouch:name==='layout'});
      try{
        const p=await context.newPage(),errors=[];
        p.on('console',m=>{
          if(m.type()==='error'&&/Shader Error|VALIDATE_STATUS|GL_INVALID/.test(m.text()))errors.push(m.text());
        });
        p.on('pageerror',e=>errors.push(e.message));
        await p.route('**/*',route=>{
          const u=new URL(route.request().url()),local=u.hostname==='voxel.test';
          if(!local&&!u.href.startsWith('https://cdn.jsdelivr.net/npm/three@0.160.0/'))return route.abort();
          const base=local?root:three;
          const file=path.resolve(base,local?u.pathname.slice(1)||'index.html':u.pathname.split('0.160.0/')[1]);
          if(!file.startsWith(base+path.sep)||!fs.existsSync(file))return route.abort();
          return route.fulfill({path:file,headers:{'Access-Control-Allow-Origin':'*'}});
        });
        await p.goto('http://voxel.test/');
        await p.waitForFunction(()=>window.DEMO);
        const result=await require('./'+name+'.cjs')(p);
        if(errors.length)throw Error(errors.join(String.fromCharCode(10)));
        console.log('PASS',name,result);
      }catch(e){process.exitCode=1;console.error('FAIL',name,e);}
      finally{await context.close();}
    }
  }finally{await browser.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1});
