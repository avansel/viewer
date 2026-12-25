const fs=require('node:fs')
const path=require('node:path')
const folder='../../../docs/source/assets'
const images=folder+'/images'
const source=name=>fs.readFileSync(path.resolve(__dirname,name),'utf8')
const url=(name,type='image/jpeg')=>'data:'+type+';base64,'+fs.readFileSync(path.resolve(__dirname,name)).toString('base64')
const tiles={}
for(let i=1;i<=5;i++){
  const dir=images+'/multires-1/'+i
  for(const name of fs.readdirSync(path.resolve(__dirname,dir))){
    if(/^[frblud]\d+_\d+\.jpg$/.test(name))tiles[i+'/'+name]=url(dir+'/'+name)
  }
}
const engine=source('../../build/avansel.js')
if(!engine.includes('export { Avansel };'))throw new Error('Unexpected Avansel build')
const code='const Avansel=(()=>{\n'+engine.split('export { Avansel };')[0]+'\nreturn Avansel\n})();\nconst tiles='+JSON.stringify(tiles)+';\n'+source('lab.js')
 .replace("import {Avansel} from './avansel.js'",'')
 .replace("'/park.jpg'",()=>JSON.stringify(url(images+'/park.jpg')))
 .replace("'/canyon.jpg'",()=>JSON.stringify(url(images+'/pano.jpg')))
 .replace("'/bay/'+(l+1)+'/'+s+y+'_'+x+'.jpg'","tiles[(l+1)+'/'+s+y+'_'+x+'.jpg']")
if(code.includes("'/bay/'"))throw new Error('Missing tiles')
let html=source('index.html')
 .replaceAll('/icon.svg',url(folder+'/avansel.svg','image/svg+xml'))
 .replace('<link rel="stylesheet" href="/lab.css">',()=>'<style>'+source('lab.css')+'</style>')
 .replace('<script type="module" src="/lab.js"></script>','')
for(const name of ['canyon','bay','park'])html=html.replace('/tn-'+name+'.jpg',url(folder+'/previews/'+name+'.jpg'))
html=html.replace('</body>',()=>'<!-- Avansel Viewer, local preview\n'+source('../../LICENSE')+'\n'+source('../../THREE-LICENSE.txt')+'\n-->\n<script type="module">\n'+code.replace(/<\/script/gi,'<\\/script')+'\n</script>\n</body>')
const file=path.resolve(__dirname,'../../files/Avansel-Motion.html')
fs.mkdirSync(path.dirname(file),{recursive:true})
fs.writeFileSync(file,html)
console.log(file,Math.round(fs.statSync(file).size/1024/1024)+' MiB',Object.keys(tiles).length,'tiles')
