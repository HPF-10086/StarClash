import {build} from 'esbuild'
import {createHash} from 'node:crypto'
import {readFile,writeFile,mkdir} from 'node:fs/promises'

const bundle=await build({
  entryPoints:['src/main.js'],bundle:true,minify:true,write:false,target:'es2020',legalComments:'inline'
})
const page=await readFile('src/index.html','utf8')
const license=await readFile('node_modules/three/LICENSE','utf8')
const code=bundle.outputFiles[0].text.replace(/<\/script/gi,'<\\/script')
const assets=['eclipse.bin','faceoff.webp','mantle.webp']
const files=await Promise.all(assets.map(name=>readFile('assets/'+name)))
const digest=createHash('sha256')
for(const data of files)digest.update(data)
const revision=digest.digest('hex').slice(0,12)
const nameOf=file=>file.replace('.','.'+revision+'.')
const script='<!-- '+license+' -->\n<script>'+code+'</script>'
const web=page.replace('<!-- game -->',()=>script).replaceAll('__REV__',revision)
await mkdir('dist',{recursive:true})
for(let i=0;i<assets.length;i++)await writeFile('dist/'+nameOf(assets[i]),files[i])
await writeFile('dist/index.html',web)
let offline=web.replace('<body>',()=>'<body><script id="eclipse-data" type="application/octet-stream">'+files[0].toString('base64')+'</script>')
for(let i=1;i<assets.length;i++){
  offline=offline.replaceAll(nameOf(assets[i]),'data:image/webp;base64,'+files[i].toString('base64'))
}
await writeFile('StarClash.html',offline)
console.log('Eclipse',revision,assets.map(nameOf).join(' '))
