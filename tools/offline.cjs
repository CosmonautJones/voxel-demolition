// node tools/offline.cjs [output.html] with esbuild and three installed.
const fs = require('node:fs'), path = require('node:path');
const root = path.resolve(__dirname,'..'), read = f => fs.readFileSync(path.join(root,f),'utf8');
const data = (file,mime) => 'data:'+mime+';base64,'+fs.readFileSync(path.join(root,file)).toString('base64');
const audio = Object.fromEntries(fs.readdirSync(path.join(root,'snd')).filter(f=>f.endsWith('.mp3')).map(f=>[f.slice(0,-4),data('snd/'+f,'audio/mpeg')]));
const three = path.resolve(path.dirname(require.resolve('three')),'..');
const license = fs.readFileSync(path.join(three,'LICENSE'),'utf8');
const passes = ['EffectComposer','RenderPass','UnrealBloomPass','OutputPass','ShaderPass','GTAOPass'];
async function build() {
  const {outputFiles} = await require('esbuild').build({
    entryPoints:[path.join(root,'js/main.js')],write:false,bundle:true,format:'esm',minify:true,
    nodePaths:[path.dirname(three)], target:'es2022',
    plugins:[{name:'offline',setup(build) {
      build.onLoad({filter:/[\\/]js[\\/](audio|render)\.js$/},({path:file})=>{
        let contents=fs.readFileSync(file,'utf8');
        if (file.endsWith('audio.js')) contents=contents.replace(/new URL\(\x60\.\.\/snd\/\$\{(\w+)\}\.mp3\x60, import\.meta\.url\)/g,'soundFiles[$1]');
        else contents=contents.replace(/Promise.all\(\['EffectComposer'.+?\.map\(n => import\(.+?\)\)\)/,
          'Promise.all(['+passes.map(p=>"import('three/addons/postprocessing/"+p+".js')").join(',')+'])');
        return {contents};
      });
    }}]
  });
  const css=(read('menu.css')+String.fromCharCode(10)+read('cosmos.css')+String.fromCharCode(10)+read('chart.css')).replace(/shots\/(\w+)\.jpg/g,(_,s)=>data('shots/'+s+'.jpg','image/jpeg'));
  const html=read('index.html').replace(/<link rel="stylesheet" href="(?:cosmos|chart).css[^>]+>/g,'').replace(/<link [^>]*https:[^>]*>/g,'')
    .replace(/<link rel="stylesheet" href="menu.css[^>]+>/,()=>'<style>'+css+'</style>')
    .replace(/<script type="importmap">[\s\S]+?<\/body>/,()=>'<script type="module">\nconst soundFiles='+JSON.stringify(audio)+';\n'+outputFiles[0].text.replace(/<\/script/gi,'<\\/script')+'\n</script>\n<!-- Three.js\n'+license+'-->\n</body>');
  if (/import\.meta\.url|import\(\x60three|https:\/\/cdn.jsdelivr/.test(html)) throw Error('Unexpected external dependency');
  fs.writeFileSync(process.argv[2]||'Voxel-Demolition.html',html);
}
build().catch(e=>{console.error(e);process.exitCode=1});
