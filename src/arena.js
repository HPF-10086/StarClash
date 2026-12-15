import * as T from 'three'
import {ImprovedNoise} from 'three/addons/math/ImprovedNoise.js'

const tau=2*Math.PI
const {smoothstep}=T.MathUtils

// The three channels store recessed stone, exposed energy and the remaining
// gold leaf of the old inscriptions. They share the same erosion at render time.
function relief(mobile,random){
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=mobile?1024:2048
  const ctx=canvas.getContext('2d')
  ctx.fillStyle='black'
  ctx.fillRect(0,0,canvas.width,canvas.height)
  ctx.translate(canvas.width/2,canvas.height/2)
  ctx.scale(canvas.width/16,canvas.height/16)
  ctx.globalCompositeOperation='lighter'
  ctx.lineJoin='round'
  function stroke(width,color){
    ctx.lineWidth=width
    ctx.strokeStyle=color
    ctx.stroke()
  }

  // Subdivide the fault lines with an offset perpendicular to each section.
  function fracture(points,width,hot){
    const chain=[points[0]]
    function split([x,z],[u,v],n){
      if(!n){chain.push([u,v]);return}
      const r=(random()-.5)*.36
      const mid=[(x+u)/2+r*(v-z),(z+v)/2-r*(u-x)]
      split([x,z],mid,n-1)
      split(mid,[u,v],n-1)
    }
    for(let i=1;i<points.length;i++)split(points[i-1],points[i],hot?5:3)
    ctx.beginPath()
    ctx.moveTo(...chain[0])
    for(let i=1;i<chain.length;i++)ctx.lineTo(...chain[i])
    stroke(width*1.85,'#510000')
    stroke(width,'#a40000')
    if(!hot)return
    stroke(width*4.3,'#000500')
    stroke(width*1.45,'#001000')
    stroke(width*.45,'#008700')
    stroke(width*.18,'#009a00')
    for(let i=8;i<chain.length;i+=8+Math.floor(random()*15)){
      const [x,z]=chain[i],a=random()*tau
      const len=.24+random()*1.43
      fracture([[x,z],[x+len*Math.cos(a),z+len*Math.sin(a)]],width*(.13+.32*random()),false)
      if(random()>.37)stroke(width*.12,'#007100')
    }
  }
  fracture([[-7.4,-1.8],[-4.3,-.68],[-3.63,.59],[-2.6,1.57],[-1.7,1.42],[-.85,.55],[.54,.26],[1.36,-.67],[2.4,-.96],[4.41,-.71],[5.1,-1.95],[7.5,-1.19]],.082,true)
  fracture([[-5.2,4.7],[-4.3,2.32],[-2.6,1.57]],.067,true)
  fracture([[-.85,.55],[-.41,1.5],[-.71,2.66],[-1.81,4.72],[-.56,7]],.049,true)
  fracture([[.54,.26],[1.48,1.01],[2.24,1.96],[3.73,1.36],[4.33,.26],[6.67,.11]],.09,true)
  fracture([[2.24,1.96],[2.08,2.62],[3.31,3.67],[4.71,5.93]],.061,true)
  fracture([[-5,-4],[-3.2,-2.45],[-1.51,-2.62],[-.63,-1.74],[1.36,-.67]],.069,true)
  for(let i=0;i<110;i++){
    const x=random()*14-7,z=random()*12-6
    fracture([[x,z],[x-1+random()*2,z-1+random()*2]],.01+random()*.026,false)
  }

  // Short, interrupted runs of carved script. Motifs rotate with the stone.
  const glyphs=[
    [-.06,-.11,0,.04,.07,-.11,0,.11],
    [-.07,.1,.06,0,0,-.1,-.06,0,.06,.1],
    [0,.107,0,-.104,-.074,-.035,.074,-.035],
    [-.07,.01,.058,-.094,.036,.09,-.038,.045,.047,-.024],
    [-.08,-.088,-.021,.107,.063,-.021,-.04,-.021]
  ]
  for(const [r,a,b] of [[1.52,-1.19,-.14],[1.52,.34,.93],[1.52,2.15,3.41],[3.64,-1.54,-.85],[3.64,-.55,.27],[3.64,.64,1.52],[3.64,2.01,2.74]]){
    for(const dr of [-.165,.155,.19]){
      ctx.beginPath()
      ctx.arc(0,0,r+dr,Math.PI/2+a,Math.PI/2+b)
      stroke(.045,'#740000')
      stroke(.017,'#00007a')
    }
    for(let angle=a+.125/r;angle<b-.08/r;angle+=.235/r){
      if(random()<.13)continue
      ctx.save()
      ctx.rotate(angle)
      ctx.translate(0,r)
      ctx.beginPath()
      const g=glyphs[Math.floor(random()*glyphs.length)]
      for(let j=0;j<g.length;j+=2)ctx.lineTo(g[j],g[j+1])
      stroke(.062,'#ae0000')
      stroke(.026,'#0000d6')
      ctx.restore()
    }
  }
  const map=new T.CanvasTexture(canvas)
  map.anisotropy=mobile?4:8
  return map
}

function obsidian(mobile,random,pulse,contacts){
  const pixels=new Uint8Array(256*256*4)
  for(let i=0;i<pixels.length;i++)pixels[i]=random()*256
  const grain=new T.DataTexture(pixels,256,256)
  grain.wrapS=grain.wrapT=T.RepeatWrapping
  grain.generateMipmaps=true
  grain.minFilter=T.LinearMipmapLinearFilter
  grain.magFilter=T.LinearFilter
  grain.needsUpdate=true
  const veins=relief(mobile,random)
  const rock=new T.MeshStandardMaterial({color:0x1f202a,vertexColors:true,metalness:.57,roughness:.57})
  rock.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,{veins:{value:veins},grain:{value:grain},pulse:{value:pulse},contacts:{value:contacts}})
    shader.vertexShader='attribute float bed; varying vec4 rockPoint;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\nrockPoint=vec4(position,bed);')
    shader.fragmentShader=`
      varying vec4 rockPoint;
      uniform sampler2D veins,grain;
      uniform vec3 pulse,contacts[8];
    `+shader.fragmentShader
      .replace('#include <color_fragment>',`#include <color_fragment>
        vec2 p=rockPoint.xz+rockPoint.y*vec2(.52,-.69);
        vec3 strata=texture2D(grain,p*.006).rgb;
        vec2 q=p+strata.xy*.12;
        vec3 a=texture2D(grain,q*.029).rgb;
        vec3 b=texture2D(grain,q*.081).rgb;
        vec3 c=texture2D(grain,p*.278).rgb;
        vec3 grit=texture2D(grain,p*1.12).rgb;
        float stone=.32*abs(strata.r-.51)+.46*abs(a.g-.5)+.24*b.x+.18*c.y+.17*grit.z;
        vec2 cut=rockPoint.xz+.025*(b.yz-.5)+.012*(c.xy-.5);
        vec3 mask=texture2D(veins,cut*vec2(.0625,-.0625)+.5).rgb*rockPoint.w;
        float wear=smoothstep(.18,.74,a.x*.51+c.z*.32+grit.r*.17);
        float fissure=mask.g*(.27+1.96*wear);
        float gold=mask.b*wear;
        diffuseColor.rgb*=max(.09,stone*2.45-.28)*(1.-.94*mask.r);
        diffuseColor.rgb+=gold*vec3(.2,.094,.031);
        float height=.022*stone+.03*strata.y+.007*a.z-.016*mask.r;
        float occlusion=0.;
        for(int i=0;i<8;i++){
          vec3 gap=rockPoint.xyz-contacts[i];
          gap.y*=1.8;
          occlusion=max(occlusion,1.-smoothstep(.13,.69,length(gap)));
        }
      `)
      .replace('#include <opaque_fragment>',`
        outgoingLight*=1.-.87*occlusion;
        #include <opaque_fragment>
      `)
      .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
        roughnessFactor=clamp(.39+.34*a.z+.21*mask.r-.16*gold,.365,.96);
      `)
      .replace('#include <normal_fragment_maps>',`
        // Use screen derivatives of the same ridges for fine surface relief.
        vec3 dx=-dFdx(vViewPosition),dy=-dFdy(vViewPosition);
        vec3 tx=cross(dy,normal),ty=cross(normal,dx);
        float det=dot(dx,tx);
        normal=normalize(max(1e-9,abs(det))*normal-sign(det)*(dFdx(height)*tx+dFdy(height)*ty));
      `)
      .replace('#include <emissivemap_fragment>',`
        vec3 left=mix(vec3(.004,.85,.99),vec3(.046,1.91,.56),strata.g);
        vec3 right=mix(vec3(1.36,.009,.015),vec3(2.92,.36,.018),wear);
        vec3 hue=mix(left*pulse.x,right*pulse.y,smoothstep(-.21,.18,p.x));
        hue=mix(vec3(1.52,.68,.084),hue,smoothstep(.27,1.4,length(p)));
        totalEmissiveRadiance=fissure*hue*(.63+.37*sin(dot(p,vec2(.8,2.1))+pulse.z+strata.z*4.))
          +gold*vec3(.124,.064,.019);
      `)
  }
  return rock
}

export function createArena(scene,mobile,feet){
  let seed=693
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223)>>>0)/4294967296
  const pulse=new T.Vector3(1,1,0)
  const contacts=feet.map(()=>new T.Vector3())
  const rock=obsidian(mobile,random,pulse,contacts)
  const noise=new ImprovedNoise()
  function elevation(x,z){
    const edge=smoothstep(Math.hypot(x,z),4.9,7.6)
    const strength=.031+.15*smoothstep(Math.abs(z),1.12,3.9)+edge*.69
    const h=noise.noise(x*.77,z*.77,9)+.45*noise.noise(x*2.7,z*2.7,8)+.27*noise.noise(x*6.7,z*6.7,12)
    return strength*h-.33*edge*edge
  }
  function add(geometry,color,floor){
    geometry.setAttribute('color',new T.Float32BufferAttribute(color,3))
    geometry.setAttribute('bed',new T.BufferAttribute(new Float32Array(color.length/3).fill(+floor),1))
    geometry.computeVertexNormals()
    const mesh=new T.Mesh(geometry,rock)
    mesh.castShadow=!floor
    mesh.receiveShadow=true
    scene.add(mesh)
  }
  // Warp a triangulated surface to a torn circular outline. Keep the central
  // run at foot level while the far edge crumbles into the void.
  const n=mobile?88:136
  const land=new T.PlaneGeometry(2,2,n,n).rotateX(-Math.PI/2)
  const pos=land.attributes.position,colors=[]
  for(let i=0;i<pos.count;i++){
    const u=pos.getX(i),v=pos.getZ(i)
    let x=u*Math.sqrt(1-v*v*.5),z=v*Math.sqrt(1-u*u*.5)
    const edge=smoothstep(Math.hypot(x,z),.75,1)
    const r=7.48+edge*(.73*noise.noise(x*5,z*5,2)+.28*(random()-.5))
    x=x*r+(random()-.5)*.073
    z=z*r+(random()-.5)*.073
    const y=elevation(x,z)
    pos.setXYZ(i,x,y,z)
    const tint=.87+.28*random()+.32*y
    colors.push(tint,tint,tint)
  }
  add(land,colors,true)

  // A single mesh of split rock faces, with angular ends and tilted crowns.
  const xyz=[],rgb=[]
  function shard(x,z,w,h,d,lean){
    const y=elevation(x,z)-h*.22
    const sides=4+Math.floor(random()*4),a=random()*tau
    const shade=.5+random()*.68
    const rings=[[],[],[]]
    for(let i=0;i<sides;i++){
      const t=a+tau*(i+random()*.34)/sides
      const dx=w*Math.sin(t),dz=d*Math.cos(t),k=.19+.47*random()
      rings[0].push([x+dx*.83,y-h*.43,z+dz*.83])
      rings[1].push([x+dx+lean*.39,y+h*(.25+.47*random()),z+dz])
      rings[2].push([x+dx*k+lean,y+h*(.75+.46*random()),z+dz*k])
    }
    function triangle(a,b,c,tint){
      xyz.push(...a,...b,...c)
      for(let i=0;i<3;i++)rgb.push(tint,tint,tint)
    }
    for(let i=0;i<sides;i++){
      const j=(i+1)%sides
      for(let k=0;k<2;k++){
        const lo=rings[k],hi=rings[k+1],tone=shade*(k?.83:.42)
        triangle(lo[i],lo[j],hi[i],tone)
        triangle(hi[i],lo[j],hi[j],tone*1.1)
      }
      if(i>0&&i<sides-1)triangle(rings[2][0],rings[2][i],rings[2][j],shade*1.24)
    }
  }
  for(let i=0;i<98;i++){
    const a=i*tau/98,r=6.72+random()*.78
    const x=Math.sin(a)*r,z=Math.cos(a)*r
    const size=.21+random()*.5
    shard(x,z,size,(.36+size*1.55*random())*(.25+.75*smoothstep(Math.abs(x),1.6,4.2)),size*.95,x*.07)
  }
  for(const side of [-1,1]){
    for(let i=0;i<8;i++){
      const x=side*(4.24+random()*1.47),z=2.61+random()*1.45
      shard(x,z,.18+random()*.22,.27+random()*.61,.29+random()*.3,side*random()*.41)
    }
  }
  for(let i=0;i<(mobile?45:80);i++){
    const cx=random()*12-6,cz=random()*8-4
    const size=.023+random()*.14*smoothstep(Math.abs(cz),1,3.8)
    for(let j=0;j<8;j++){
      const r=size*(.32+.94*random())
      shard(cx+random()-.5,cz+random()-.5,r,r*(.47+random()),r*.72,(random()-.5)*r)
    }
  }
  const fragments=new T.BufferGeometry()
  fragments.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
  add(fragments,rgb,false)
  return (time,lead,impact)=>{
    feet.forEach((foot,i)=>foot.getWorldPosition(contacts[i]))
    pulse.set(1+.45*lead+impact*.85,1-.45*lead+impact*.85,time*1.62)
  }
}
