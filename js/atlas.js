// Only the active island owns a simulation and GPU resources. A session
// holds one frozen frame per visited island, independent of replay history.
import {islandFrame} from './history.js';

export const atlas={id:4,ruins:new Map()};
const saved=new Map();

export function saveIsland(meta){
  const state=typeof meta.state==='function'?meta.state():meta.state;
  const frame=islandFrame({...meta,state});
  saved.set(atlas.id,frame);
  atlas.ruins.set(atlas.id,state.standing.slice());
  return frame;
}

export function loadIsland(id){
  return saved.get(id)??null;
}

export function forgetIsland(id){
  saved.delete(id);
  atlas.ruins.delete(id);
}

export function clearAtlas(){
  saved.clear();
  atlas.ruins.clear();
  atlas.id=4;
}
