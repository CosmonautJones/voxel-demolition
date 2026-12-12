import {renderer} from './render.js';
import {audioInit,captureAudio} from './audio.js';

let recording=null;
export function stopClip(){
  if(recording?.state==='recording')recording.stop();
}
export function setupClip(button){
  if(!window.MediaRecorder||!renderer.domElement.captureStream){button.hidden=true;return;}
  button.onclick=()=>{
    if(recording){stopClip();return;}
    const data=[];
    let stream,audio,timer,rec,done=false;
    function finish(failed){
      if(done)return;
      done=true;clearTimeout(timer);
      try{audio?.stop();}catch{}
      for(const track of stream?.getTracks()||[])track.stop();
      recording=null;
      button.classList.remove('live');
      button.textContent=failed?'Retry clip':'Record';
      button.title=failed?'Recording failed. Check browser capture support and try again.':'Record up to 30 seconds';
      if(failed)return;
      const a=document.createElement('a');
      a.href=URL.createObjectURL(new Blob(data,{type:rec.mimeType}));
      a.download='Storm-'+Date.now()+(rec.mimeType.includes('mp4')?'.mp4':'.webm');
      a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
    }
    try{
      stream=renderer.domElement.captureStream(30);
      // A browser without audio capture can still produce a silent clip.
      try{
        audioInit();audio=captureAudio();
        if(audio?.track)stream.addTrack(audio.track);
      }catch{audio?.track?.stop();}
      rec=recording=new MediaRecorder(stream,{videoBitsPerSecond:6500000});
      rec.ondataavailable=e=>{if(e.data.size)data.push(e.data);};
      rec.onerror=()=>finish(true);
      rec.onstop=()=>finish(!data.length);
      rec.start();
      button.textContent='Save clip';button.title='Save recording';button.classList.add('live');
      timer=setTimeout(stopClip,30000);
    }catch{finish(true);}
  };
}
