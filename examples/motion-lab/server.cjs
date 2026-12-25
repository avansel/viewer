const http=require('node:http')
const fs=require('node:fs')
const path=require('node:path')
const port=Number(process.env.PORT||4178)
const files = {
  '/':'index.html', '/lab.css':'lab.css', '/lab.js':'lab.js',
  '/avansel.js':'../../build/avansel.js', '/avansel.js.map':'../../build/avansel.js.map',
  '/icon.svg':'../../../docs/source/assets/avansel.svg',
  '/park.jpg':'../../../docs/source/assets/images/park.jpg',
  '/canyon.jpg':'../../../docs/source/assets/images/pano.jpg'
}
for(const scene of ['bay','park','canyon'])files['/tn-'+scene+'.jpg']='../../../docs/source/assets/previews/'+scene+'.jpg'
const types={'.jpg':'image/jpeg','.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.map':'application/json'}
http.createServer((req,res)=>{
  if(!['127.0.0.1:'+port,'localhost:'+port].includes(req.headers.host)||!['GET','HEAD'].includes(req.method))return res.writeHead(403).end()
  const key=req.url.split('?')[0]
  let file=Object.hasOwn(files,key)?files[key]:null
  if(/^\/bay\/[1-5]\/[frblud]\d{1,2}_\d{1,2}\.jpg$/.test(key))file='../../../docs/source/assets/images/multires-1/'+key.slice(5)
  if(!file)return res.writeHead(404).end()
  const src=path.resolve(__dirname,file)
  fs.stat(src,(err,info)=>{
    if(err||!info.isFile())return res.writeHead(404).end()
    res.writeHead(200,{'Content-Type':types[path.extname(src)],'Content-Length':info.size,'Cache-Control':src.endsWith('.jpg')?'private, max-age=300':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'"})
    if(req.method==='HEAD')return res.end()
    fs.createReadStream(src).on('error',()=>res.destroy()).pipe(res)
  })
}).listen(port,'127.0.0.1',()=>console.log('Avansel preview at http://127.0.0.1:'+port+'/'))
