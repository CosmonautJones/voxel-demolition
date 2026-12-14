// One session per trip into space. Only the foreground scene owns the
// renderer. Inactive systems keep their simulation state, never a WebGL loop.
const routes=[
  ['Worlds','Ocean world','Collide moons and planets'],
  ['Rings','Ice rings','Disturb an orbiting swarm'],
  ['Binary','Twin suns','Build a circumbinary system'],
  ['Magma','Magma belt','Scatter a volcanic debris belt'],
  ['Universe','Galaxy','Merge two galaxies'],
  ['Cosmos','Cosmos','Shape four star systems'],
  ['Perigee','Perigee','Fracture a satellite']
];
const regions=['universe','worlds','rings','binary','magma'];
export function setupSpace({begin,end,relay}){
  const hub=document.createElement('dialog');
  hub.id='spaceDeck';
  hub.setAttribute('aria-label','Space Sandbox');
  hub.innerHTML=`<div class="deckTop"><div><small>Voxel Demolition</small><h2>Space Sandbox</h2></div>
    <button id="deckClose">Back</button></div>
    <div class="ports">${routes.map(([key,title,desc])=>'<button id="open'+key+'" data-port="'+key.toLowerCase()+'"><strong>'+title+'</strong><span>'+desc+'</span></button>').join('')}</div>
    <p>Switch destinations from the title in each scene. Other areas pause until you return. Menu ends this session.</p>`;
  document.body.append(hub);
  const home=document.getElementById('openSpace');
  const sessions={};
  let current=null,busy=false,next=null;
  function deck(){
    if(busy)return;
    for(const el of hub.querySelectorAll('[data-port]'))el.setAttribute('aria-current',String(el.dataset.port===current?.port()));
    hub.showModal();
  }
  hub.querySelector('#deckClose').onclick=()=>hub.close();
  home.onclick=deck;
  function finish(){
    current=null;
    if(next){
      const port=next;next=null;
      show(port);
    }else{
      for(const key in sessions)delete sessions[key];
      history.replaceState(null,'',location.pathname+location.search);
      end();home.focus({preventScroll:true});
    }
  }
  async function show(port){
    if(busy)return;
    hub.close();
    if(current){
      if(current.port()===port)return;
      next=port;current.close();return;
    }
    busy=true;
    history.replaceState(null,'','#'+port);
    begin();
    try{
      if(port==='perigee'){
        const {openPerigee}=await import('./perigee.js');
        current=openPerigee(finish,sessions);
      }else if(port==='cosmos'){
        const {openCosmos}=await import('./cosmos.js');
        current=openCosmos(finish,relay,sessions);
      }else{
        const {openUniverse}=await import('./universe.js');
        current=openUniverse(finish,sessions,port==='cataclysm'?1:regions.indexOf(port));
      }
      const title=document.querySelector('#universe h1,#cosmos header b,#perigee h1');
      title.role='button';title.tabIndex=0;title.title='Switch destination';title.classList.add('spaceTitle');
      title.onclick=deck;
      title.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();deck();}};
    }catch(err){finish();throw err;}
    finally{busy=false;}
  }
  for(const el of hub.querySelectorAll('[data-port]'))el.onclick=()=>show(el.dataset.port);
  const route=location.hash.slice(1);
  if(route==='space')deck();
  if(route==='cataclysm')show('cataclysm');
  if(routes.some(([key])=>key.toLowerCase()===route))show(route);

}