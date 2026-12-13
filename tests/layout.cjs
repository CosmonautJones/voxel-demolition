module.exports=async p=>{
const sizes=[[320,568],[375,667],[390,844],[568,320],[667,375],[844,390],[1024,600],[1280,720],[1920,1080]];
async function inspect(mode){
 for(const [width,height] of sizes){
 await p.setViewportSize({width,height});
 let issues=await p.evaluate(()=>[...document.querySelectorAll('#start button,#rift button,#rift input')].filter(b=>b.offsetWidth&&!b.closest('.pane')&&!b.disabled).flatMap(b=>{
 const r=b.getBoundingClientRect(),t=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
 return !b.contains(t)||r.right>innerWidth+1||r.bottom>innerHeight+1||r.left<-1||b.scrollWidth>b.clientWidth+3?[b.id+' '+Math.round(r.x)+','+Math.round(r.y)+' '+(t?.id||'-')]:[]}));
 if(issues.length)throw Error(mode+" "+width+" "+issues.join(", "));
 }}
await inspect('menu');
await p.tap('#openRift');await inspect('Rift');await p.tap('#riftSwitch');await inspect('Storm');
await p.mouse.click(953,420);await p.waitForSelector('#review:enabled',{timeout:15000});await p.click('#review');await p.click('#playFilm');await inspect('replay');

await p.setViewportSize({width:390,height:844});
await p.tap('#review');await p.tap('#riftReset');
const before=await p.evaluate(()=>DEMO.stats().voxels);
for(let i=0;i<4;i++)await p.tap('#nextView');
await p.waitForFunction(async()=>{
  const {scene}=await import('./js/render.js');
  return scene.children.some(c=>c.isPointLight&&c.intensity>0&&c.distance===2.7);
});
const lens=await p.evaluate(async()=>{
  const {camera}=await import('./js/render.js');
  const {storm}=await import('./js/storm.js');
  return [storm.range*Math.max(52,39/camera.aspect),DEMO.stats().voxels];
});
if(Math.abs(lens[0]-1.404)>.001||lens[1]!==before)throw Error('Camera preset '+lens);
await p.tap('#homeView');
const d=await p.context().newCDPSession(p);
const fire=(type,xs)=>d.send('Input.dispatchTouchEvent',{type,touchPoints:xs.map((x,id)=>({x,y:420,id}))});
await fire('touchStart',[150,230]);await fire('touchMove',[115,285]);await fire('touchEnd',[]);
const zoom=await p.evaluate(async()=>(await import('./js/storm.js')).storm.range);
if(zoom>=1||await p.evaluate(()=>DEMO.stats().voxels)!==before)throw Error('pinch failed or caused damage');
await p.tap('#pauseRun');await p.tap('#continueRun');await p.tap('#homeView');
await p.tap('#fly');await inspect('Flight');
await p.setViewportSize({width:390,height:844});
await p.tap('#power2');await p.tap('#cast');await p.waitForFunction(()=>document.querySelector('#cast').textContent==='Throw');
await p.tap('#cast');await p.waitForFunction(()=>document.querySelector('#cast').textContent==='Pull');
return sizes.length+' viewport sizes and touch navigation';
};
