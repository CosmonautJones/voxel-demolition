import {renderer} from './render.js';
import {audioInit,captureAudio} from './audio.js';

let recording=null;
export function stopClip(){if(recording?.state==='recording')recording.stop();}
export function setupClip(button){
  if(!window.MediaRecorder||!renderer.domElement.captureStream){button.hidden=true;return;}
  button.onclick=()=>{
    if(recording){stopClip();return;}
    audioInit();
    const stream=renderer.domElement.captureStream(30), audio=captureAudio();
    if(audio)stream.addTrack(audio.track);
    const data=[];
    try{
      const rec=recording=new MediaRecorder(stream,{videoBitsPerSecond:6500000});
      button.textContent='Save clip';button.classList.add('live');
      const timer=setTimeout(stopClip,30000);
      rec.ondataavailable=e=>{if(e.data.size)data.push(e.data);};
      rec.onstop=()=>{
        clearTimeout(timer);audio?.stop();stream.getTracks().forEach(t=>t.stop());
        recording=null;button.textContent='Record';button.classList.remove('live');
        if(!data.length)return;
        const a=document.createElement('a');
        a.href=URL.createObjectURL(new Blob(data,{type:rec.mimeType}));
        a.download='Storm-'+Date.now()+(rec.mimeType.includes('mp4')?'.mp4':'.webm');
        a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
      };
      rec.start();
    }catch{
      audio?.stop();stream.getTracks().forEach(t=>t.stop());recording=null;
      button.textContent='Unavailable';button.disabled=true;
    }
  };
}
