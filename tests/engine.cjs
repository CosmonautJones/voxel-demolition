// Browser regression suite for the standalone distribution. No server or CDN needed.
const {chromium} = require('playwright');
const {pathToFileURL} = require('node:url');
const {resolve} = require('node:path');
const assert = require('node:assert/strict');
const url = pathToFileURL(resolve(process.argv[2] || 'Voxel-Demolition.html')).href;
async function run() {
  const browser = await chromium.launch({executablePath:process.env.CHROME_PATH || undefined,
    args:process.platform==='win32'?['--enable-gpu','--use-angle=d3d11']:['--enable-unsafe-swiftshader']});
  const errors=[];
  try {
    const page=await browser.newPage({viewport:{width:1100,height:700}});
    page.on('pageerror',e=>errors.push(String(e)));
    page.on('console',m=>{if(m.type()==='error') errors.push(m.text().slice(0,300))});
    page.on('request',r=>{if(/^https?:/.test(r.url())) errors.push(r.url())});
    await page.goto(url);
    await page.waitForFunction(()=>window.DEMO);
    const result=await page.evaluate(()=>{
      const d=window.DEMO, fail=(ok,label)=>{if(!ok)throw Error(label)};
      const validate=label=>{
        const c=d.check(), s=d.stats();
        fail(!c.bad && c.table===c.voxels && Number.isFinite(s.load),label+' index '+JSON.stringify(c));
        for(const b of d.chunks) fail([...b.mesh.position.toArray(),...b.vel.toArray(),...b.mesh.quaternion.toArray()].every(Number.isFinite),label+' body');
      };
      d.set({cine:false});
      const times=[],sites=d.SCENES.length;
      for(let i=0;i<sites;i++){
        d.setLevel(i);validate('site '+i);
        if (i===5 || i===1) {
          const start=performance.now();d.reset();times.push([d.stats().scene,performance.now()-start]);validate('rebuild '+i);
        }
      }
      for(let i=0;i<d.CAMP.length;i++){
        d.setMission(i);validate('job '+i);fail(d.stats().gravity===9.81,'campaign gravity');
      }
      for(let i=0;i<d.ACTV.length;i++){d.setActivity(i);validate('activity '+i)}
      const moon=d.ACTV.findIndex(a=>a.name==='Moon Base');d.setActivity(moon);
      const m=d.stats();fail(m.gravity===1.62&&!m.bodies&&!m.fragments,'unstable Moon Base');
      for(let j=0;j<90;j++)d.tick(1/90);
      fail(d.stats().voxels===m.voxels && !d.chunks.length,'lunar drift');
      const falls=[];
      for(const rate of [20,30,60,90,120]){
        d.setActivity(moon);
        d.pl.y=12;d.pl.ground=false;d.pl.vy=0;
        for(let j=0;j<rate;j++)d.tick(1/rate);
        falls.push(12-d.pl.y);validate('fall '+rate);
      }
      fail(Math.max(...falls)-Math.min(...falls)<1e-6,'frame dependent jump '+falls);
      // Landing on the one-cell roof of the west habitat at very high speed.
      d.setActivity(moon);
      const x=92,z=154;
      let y=d.NY-1;
      while(y>=0&&!d.mat[(y*d.NZ+z)*d.NX+x])y--;
      const top=(y+1)*d.VS;
      fail(top>0 && !d.mat[((y-1)*d.NZ+z)*d.NX+x],'missing thin roof');
      Object.assign(d.pl,{x:(x+.5)*d.VS,z:(z+.5)*d.VS,y:top+.9,vy:-65,ground:false});
      d.tick(.05);
      fail(d.pl.ground && Math.abs(d.pl.y-top)<1e-6,'tunnelled through landing surface');
      d.setMission(0);d.tick(.05);
      const t=d.mission.t;
      for(let i=0;i<10;i++)d.tick(.05);
      fail(Math.abs(d.mission.t-t-.5)<1e-5,'manual tick did not advance');
      fail(d.stressStats().nonZero>0,'missing stress map');
      const center=[(d.OX+90)*d.VS,1,(d.OZ+60)*d.VS];
      const original=d.stats().voxels;d.explode(...center,2.2);
      const signature=()=>JSON.stringify([d.check(),d.stats().load,d.chunks.length,d.stats().fragments,d.mission.t]);
      const before=signature(),start=performance.now();
      for(let i=0;i<100;i++)d.setStressView(!(i%2));
      const toggles=performance.now()-start;
      fail(signature()===before,'stress toggle changed physics');
      let peak=0;
      for(let i=0;i<180;i++){
        d.tick(1/60);peak=Math.max(peak,d.chunks.length);
        if(i%15===0)validate('collapse '+i);
      }
      fail(d.stats().voxels<original && peak>0,'collapse did not release a body');
      d.reset();validate('rebuild');fail(d.stats().voxels===original && !d.chunks.length,'reset mismatch');
      d.setSkirmish({mode:0});validate('skirmish');
      d.setMission(0);
      return {sites,contracts:d.CAMP.length,activities:d.ACTV.length,lunarVoxels:m.voxels,falls,peakBodies:peak,toggle100ms:toggles,rebuildMs:times};
    });
    console.log(JSON.stringify(result,null,2));
    await page.click('[data-page=prefs]');
    await page.click('#quality');
    await page.click('#sMute');
    assert.equal(await page.evaluate(()=>DEMO.audio().gain),0);
    await page.click('#sMute');
    await page.click('[data-page=play]');
    await page.click('#go');await page.waitForFunction(()=>DEMO.mission.t>.1);
    const look=await page.evaluate(()=>{
      const d=DEMO;
      const move=(sens,invY)=>{
        d.set({sens,invY});const {yaw,pitch}=d.pl;
        document.dispatchEvent(new MouseEvent('mousemove',{movementX:10,movementY:10}));
        return [d.pl.yaw-yaw,d.pl.pitch-pitch];
      };
      const a=move(.5,false),b=move(2,true);d.set({sens:1,invY:false});
      return Math.abs(b[0]/a[0]-4)<.001 && a[1]*b[1]<0;
    });
    assert.ok(look,'sensitivity or inversion ignored');
    await page.keyboard.press('u');
    assert.ok(await page.evaluate(()=>DEMO.stressView));
    await page.keyboard.press('u');
    assert.equal(await page.evaluate(()=>DEMO.stressView),false);
    await page.keyboard.press('Escape');
    await page.waitForFunction(()=>document.getElementById('start').style.display!=='none');
    const paused=await page.evaluate(()=>DEMO.mission.t);
    await page.waitForTimeout(200);
    const frozen=await page.evaluate(()=>DEMO.renderer.info.render.frame);
    await page.waitForTimeout(350);
    assert.equal(await page.evaluate(()=>DEMO.mission.t),paused);
    assert.equal(await page.evaluate(()=>DEMO.renderer.info.render.frame),frozen,'GPU redraw while paused');
    await page.click('#go');await page.waitForFunction(t=>DEMO.mission.t>t+.1,paused);
    await page.keyboard.press('Escape');
    await page.click('#moon');await page.click('#gravity');
    assert.equal(await page.evaluate(()=>DEMO.stats().gravity),9.81);
    await page.click('#gravity');assert.equal(await page.evaluate(()=>DEMO.stats().gravity),3.71);
    await page.click('[data-t=camp]');assert.equal(await page.evaluate(()=>DEMO.stats().gravity),9.81);
    await page.reload();await page.waitForFunction(()=>window.DEMO);
    assert.equal(await page.evaluate(()=>DEMO.stats().shadows),'Low');
    const mobile=await browser.newPage({hasTouch:true,viewport:{width:844,height:390}});
    mobile.on('pageerror',e=>errors.push(String(e)));
    await mobile.goto(url);await mobile.waitForFunction(()=>window.DEMO);
    await mobile.tap('#go');
    await mobile.tap('#tact [data-k=More]');
    await mobile.tap('#tact [data-k=KeyU]');
    assert.ok(await mobile.evaluate(()=>DEMO.stressView),'touch stress control');
    await mobile.tap('#tact [data-k=Escape]');
    await mobile.tap('#moon');
    assert.equal(await mobile.evaluate(()=>DEMO.stats().gravity),1.62);
    await mobile.close();
    assert.deepEqual(errors,[]);console.log('PASS offline, simulation, pause/resume and gravity isolation');
  } finally {await browser.close();if(errors.length)console.error(errors)}
}
run().catch(e=>{console.error(e);process.exitCode=1});
