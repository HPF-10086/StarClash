import * as T from 'three'
import {gunzipSync} from 'three/addons/libs/fflate.module.js'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'

async function binary(){
  const embedded=document.getElementById('eclipse-data')
  if(embedded){
    const bytes=Uint8Array.from(atob(embedded.textContent),c=>c.charCodeAt(0))
    embedded.remove()
    return bytes
  }
  const response=await fetch('eclipse.__REV__.bin')
  if(!response.ok)throw Error('Eclipse '+response.status)
  return new Uint8Array(await response.arrayBuffer())
}

export async function loadEclipse(){
  const [bytes,fur]=await Promise.all([binary(),new T.TextureLoader().loadAsync('mantle.__REV__.webp')])
  fur.colorSpace=T.SRGBColorSpace
  fur.anisotropy=4
  const data=gunzipSync(bytes)
  const length=new DataView(data.buffer,data.byteOffset).getUint32(0,true)
  const manifest=JSON.parse(new TextDecoder().decode(data.subarray(4,4+length)))
  const read=(offset,Type,count)=>new Type(data.buffer,data.byteOffset+4+length+offset,count)
  return {manifest,read,fur}
}

function surface(name){
  if(name.startsWith('Alloy |'))return 14
  if(/Black nickel|Graphite|Oxide|Fibre/.test(name))return 2
  if(/Tungsten|Anodized bevel/.test(name))return 3
  if(/Jade/.test(name))return 4
  if(/Emerald iris|Core/.test(name))return 5
  if(/guard coat/.test(name))return 6
  if(name==='Enamel'||name==='Ivory')return 7
  if(/Gums|Vermilion/.test(name))return 8
  if(/Lingual/.test(name))return 9
  if(/Dark recess|Limbal ring|Umbra/.test(name))return 12
  if(/Iris|Eye fire|Pupil|canthus/.test(name))return 10
  if(/Rhinarium/.test(name))return 11
  if(/swept enamel/.test(name))return 13
  return 0
}

// Reflect a bank of long strip lights in the lacquer. World-space directions
// keep the highlights fixed in the studio as the viewer orbits the actors.
function finish(bull,studio,body){
  const {fur,flash,grain,joints}=studio
  return new T.ShaderMaterial({
    uniforms:{pigment:{value:bull?new T.Vector3(.004,.49,.037):new T.Vector3(.69,.005,.014)},
      joints:{value:joints[Number(bull)]},grainMap:{value:grain},
      fur:{value:fur},flash,body:{value:body??new T.Matrix4()},morph:{value:0}},
    vertexShader:`
      uniform mat4 body;
      uniform float morph;
      attribute vec3 change;
      attribute vec4 coat;
      attribute vec4 brushed;
      attribute float cavity;
      varying float recess;
      attribute float slot;
      varying vec3 world,N,local;
      varying vec2 tex;
      varying vec4 mask;
      varying vec4 finishMap;
      flat varying float part;
      void main(){
        vec4 p=vec4(position+change*morph,1.);
        vec4 w=mix(modelMatrix*p,body*p,coat.y);
        N=mix(mat3(modelMatrix)*normal,mat3(body)*normal,coat.y);
        world=w.xyz;
        tex=uv;
        local=position;
        part=slot;
        mask=coat;
        finishMap=brushed;
        recess=cavity;
        gl_Position=projectionMatrix*viewMatrix*w;
      }`,
    fragmentShader:`
      uniform vec3 pigment;
      uniform vec4 flash;
      uniform sampler2D fur;
      uniform sampler2D grainMap;
      uniform vec4 joints[4];
      varying float recess;
      varying vec3 world,N,local;
      varying vec2 tex;
      varying vec4 mask;
      varying vec4 finishMap;
      flat varying float part;
      float box(vec3 r,vec3 dir,vec2 span,float tilt){
        vec3 d=normalize(dir);
        vec3 x=normalize(cross(vec3(0,1,0),d)),y=cross(d,x);
        vec2 p=vec2(dot(x,r),dot(y,r));
        p=mat2(cos(tilt),sin(tilt),-sin(tilt),cos(tilt))*p;
        vec2 q=abs(p)/(span*.77);
        float w=pow(pow(q.x,4.)+pow(q.y,4.),.25);
        return smoothstep(.26,.74,dot(r,d))*(.73*(1.-smoothstep(.42,1.19,w))+.27*(1.-smoothstep(.5,2.45,w)));
      }
      float sq(float x){return x*x;}
      // Four moving volumes approximate the occlusion under a shoulder or
      // haunch. The surface facing away from its own centre stays unshadowed.
      float contact(vec3 n){
        float light=1.;
        for(int i=0;i<4;i++){
          vec3 d=joints[i].xyz-world;
          float r=joints[i].w;
          float l=max(.002,length(d));
          light*=1.-.84*max(dot(n,d/l),0.)*(1.-smoothstep(.62*r,2.2*r,l));
        }
        return light;
      }
      void main(){
        vec3 n=normalize(N),v=normalize(cameraPosition-world);
        bool shell=part==14.;
        // Anisotropic grain and sparse clear-coat scratches stay in the
        // authored ring coordinates, even while a leg bends or turns.
        vec2 axis=finishMap.xy;
        vec3 dust=texture2D(grainMap,axis*vec2(.035,.036)).rgb-.5;
        vec2 flute=vec2(axis.x,axis.y+.36*axis.x);
        float scuff=texture2D(grainMap,flute*vec2(.005,.028)).r;
        scuff=smoothstep(.713,.94,scuff);
        float liner=max(finishMap.z,.98*finishMap.w);
        float graphite=shell?mask.x:liner;
        float bevel=shell?mask.z:0.;
        float signal=shell?mask.w:0.;
        float satin=clamp((shell?.16:.21)+.28*graphite+.158*dust.g+.14*scuff,.09,.65);
        vec3 r=reflect(-v,normalize(n+(.022+.018*graphite)*dust));
        float side=pigment.g>pigment.r?-1.:1.;
        float edge=1.-clamp(dot(n,v),0.,1.);
        float grad=clamp(.53+.52*n.y+.13*n.z,.0,1.);
        float key=box(r,vec3(-.13,1.,.36),vec2(.68,.047+.15*satin),.08)
                 +box(r,vec3(side,.55,.75),vec2(.058+.21*satin,.51),.33*side)*.83
                 +box(r,vec3(-side*.7,.39,1.),vec2(.39,.046+.15*satin),-.24*side)*.75;
        float rim=box(r,vec3(0,.67,-1.),vec2(.87,.101),0.);
        float glow=box(r,vec3(.24,.91,.18),vec2(.89,.44),.12)
                  +box(r,vec3(side,.09,-.42),vec2(.28,.84),-.12)
                  +box(r,vec3(-side,-.41,.0),vec2(.73,.09),-.11);
        float foot=smoothstep(.0,.37,world.y);
        float ao=(.29+.71*foot)*contact(n)*max(.042,sq(1.-recess));
        float grain=fract(52.982*fract(dot(local.xy+local.z,vec2(7.29,3.3))))-.5;
        float line=shell?0.:mask.z*exp(-sq((mask.w-.516)*13.));
        vec3 shine=vec3(.91,.956,1.)*(key*1.88+rim*3.25);
        float fresnel=pow(edge,4.);
        vec3 base=mix(pigment,vec3(.009,.015,.026),graphite);
        base=mix(base,vec3(.34,.39,.44),bevel);
        float angular=.26+.74*smoothstep(-.62,.65,n.y+.23*n.z);
        float spec=(1.-1.47*satin)*(.75+.38*dust.r+.23*scuff);
        vec3 paint=base*(.014+.114*grad*grad+glow*.91+.72*key+rim*1.9)*angular;
        float stripe=box(r,vec3(-side,.28,-.52),vec2(.06,.63),-.37*side);
        float top=box(r,vec3(.35,.81,.56),vec2(.42,.045),-.25);
        paint+=shine*(spec+.69*bevel)*mix(vec3(1.),.46+base*.74,.56);
        float rimLight=.21+.79*smoothstep(-.92,.21,n.y+.27*n.z);
        paint+=base*((.15*sq(edge)+2.21*fresnel)*rimLight+1.25*stripe+.34*top);
        paint+=vec3(.003,.006,.013)*grad*(.32+graphite)+spec*(.48*stripe+.35*top);
        // The wet floor and lights from the opposing side reflect at grazing angles.
        vec3 floorTint=mix(vec3(.012,.54,.092),vec3(.92,.022,.043),smoothstep(-1.1,1.1,world.x+2.4*r.x));
        float horizon=exp(-sq((r.y+.12)*10.));
        paint+=floorTint*(.013+.22*bevel+.12*fresnel)*horizon;
        paint+=base*box(r,vec3(side*.35,-.6,1.),vec2(.56,.14),-.36*side)*.14;
        paint*=1.-.89*line;
        paint*=1.+.29*dust.g-.62*scuff;
        paint+=vec3(.044,.049,.052)*scuff*grad;
        paint+=pigment*signal*6.5+vec3(.73,.88,.93)*sq(signal);
        vec3 c=paint;
        if(part==2.)c=.118*paint+.018*grad+.17*shine;
        if(part==3.)c=(.018+.16*grad*grad+1.4*shine+.67*top)+pigment*(.32*glow+.64*edge);
        if(part==4.)c=paint*.83+pigment*(.035+.07*grad+pow(edge,3.)*3.)+shine*.56;
        if(part==5.)c=pigment*(.14+mask.x*4.6)+vec3(3.5)*pow(mask.x,6.);
        if(part==6.||part==13.){
          vec3 skin=texture2D(fur,tex).rgb*vec3(1.09,.93,.84);
          skin*=.18+grad*.77+max(0.,n.z)*.11;
          skin+=pigment*(2.6*pow(edge,5.)+.06*key)+.023*shine;
          float throat=1.-.58*smoothstep(.0,.74,-n.y)*(1.-smoothstep(.45,.98,mask.y));
          c=mix(skin,paint*throat,part==6.?0.:mask.x);
        }
        float faceLight=max(dot(n,normalize(vec3(-side,.53,.65))),0.);
        if(part==7.)c=vec3(1.,.64,.35)*(.12+.29*grad+.86*faceLight)+shine*.37+pigment*.35*edge;
        if(part==8.)c=vec3(.15,.012,.011)*(.05+faceLight)+.08*shine;
        if(part==9.)c=vec3(.31,.022,.033)*(.1+faceLight*.7+grad*.26)+.27*shine;
        if(part==10.)c=vec3(6.1,.061,.008)+vec3(2.7)*key;
        if(part==11.)c=vec3(.021,.019,.021)*(.14+sq(grad)+grain*.66)+.19*shine+pigment*.09*edge;
        if(part==12.)c=vec3(.009,.001,.002);
        if(part==5.||part==10.)ao=1.;
        vec3 d=flash.xyz-world;
        c+=vec3(1.,.56,.25)*flash.w*(.048+.27*max(dot(n,normalize(d)),0.))/(.066+dot(d,d));
        gl_FragColor=vec4(c*ao,1.);
      }`
  })
}

function brushing(part,read,n){
  const result=new Float32Array(n*4)
  const grain=part.brush==null?null:read(part.brush,Int16Array,2*n)
  const liner=part.liner==null?null:read(part.liner,Uint8Array,n)
  const tendon=part.tendon==null?null:read(part.tendon,Uint8Array,n)
  for(let i=0;i<n;i++){
    if(grain){
      result[i*4]=grain[i*2]/128
      result[i*4+1]=grain[i*2+1]/128
    }
    if(liner)result[i*4+2]=liner[i]/255
    if(tendon)result[i*4+3]=tendon[i]/255
  }
  return new T.BufferAttribute(result,4)
}

function geometry(part,read){
  const g=new T.BufferGeometry(),n=part.count
  const vec=(name,data,size,normalized=false)=>g.setAttribute(name,new T.BufferAttribute(data,size,normalized))
  vec('position',Float32Array.from(read(part.pos,Int16Array,n*3),x=>x/4096),3)
  vec('normal',read(part.normal,Int8Array,n*3),3,true)
  vec('uv',part.uv==null?new Uint16Array(n*2):read(part.uv,Uint16Array,n*2),2,true)
  vec('coat',part.attr==null?new Uint8Array(n*4):read(part.attr,Uint8Array,n*4),4,true)
  g.setAttribute('brushed',brushing(part,read,n))
  vec('cavity',part.cavity==null?new Uint8Array(n):read(part.cavity,Uint8Array,n),1,true)
  const palette=part.materials.map(surface)
  vec('slot',part.slot==null?new Uint8Array(n).fill(palette[0]):Uint8Array.from(read(part.slot,Uint8Array,n),i=>palette[i]),1)
  vec('change',part.delta==null?new Float32Array(n*3):Float32Array.from(read(part.delta,Int16Array,n*3),x=>x/16384),3)
  g.setIndex(new T.BufferAttribute(read(part.tri,Uint16Array,part.indices),1))
  return g
}

// Indexed dynamic geometry only. Accumulate triangle area vectors directly
// into the persistent upload buffer for the eight deforming guards.
function updateGuardNormals(geom){
  const p=geom.attributes.position.array,n=geom.attributes.normal.array,index=geom.index.array
  n.fill(0)
  for(let i=0;i<index.length;i+=3){
    const a=3*index[i],b=3*index[i+1],c=3*index[i+2]
    const x=p[b]-p[a],y=p[b+1]-p[a+1],z=p[b+2]-p[a+2]
    const u=p[c]-p[a],v=p[c+1]-p[a+1],w=p[c+2]-p[a+2]
    const nx=y*w-z*v,ny=z*u-x*w,nz=x*v-y*u
    n[a]+=nx;n[a+1]+=ny;n[a+2]+=nz
    n[b]+=nx;n[b+1]+=ny;n[b+2]+=nz
    n[c]+=nx;n[c+1]+=ny;n[c+2]+=nz
  }
  for(let i=0;i<n.length;i+=3){
    const length=Math.sqrt(n[i]*n[i]+n[i+1]*n[i+1]+n[i+2]*n[i+2])
    if(length>0){
      n[i]/=length;n[i+1]/=length;n[i+2]/=length
    }
  }
  geom.attributes.normal.needsUpdate=true
}

// Same four-point interpolation as the Blender conform modifier, in the
// reduced limb grid. Precompute the weights once, then deform with each pose.
function guardMesh(scene,read,leg,skin,material){
  const {cols,rows,guard}=leg
  const {count}=guard
  const grid=read(guard.grid,Float32Array,count*3)
  const finish=read(guard.finish,Uint8Array,count*3)
  const ids=new Uint16Array(count*4),weights=new Float32Array(count*4)
  const brush=new Float32Array(count*4),coat=new Uint8Array(count*4)
  for(let i=0;i<count;i++){
    const row=grid[i*3],col=grid[i*3+1]
    const u=row*(rows-1)/66,v=col*cols/48
    const r=Math.floor(u),c=Math.floor(v),a=u-r,b=v-c
    const k=i*4
    ids[k]=3*(r*cols+(c+cols)%cols)
    ids[k+1]=3*(r*cols+(c+1+cols)%cols)
    ids[k+2]=ids[k]+3*cols
    ids[k+3]=ids[k+1]+3*cols
    weights.set([(1-a)*(1-b),(1-a)*b,a*(1-b),a*b],k)
    brush[k]=row*.22
    brush[k+1]=col*1.43+.94*Math.sin(row*.146)
    coat[k]=finish[i*3]
    coat[k+2]=finish[i*3+1]
    coat[k+3]=finish[i*3+2]
  }
  const geom=new T.BufferGeometry()
  const vertices=new T.BufferAttribute(new Float32Array(count*3),3).setUsage(T.DynamicDrawUsage)
  geom.setAttribute('position',vertices)
  geom.setAttribute('normal',new T.BufferAttribute(new Float32Array(count*3),3).setUsage(T.DynamicDrawUsage))
  geom.setAttribute('slot',new T.BufferAttribute(new Uint8Array(count).fill(14),1))
  geom.setAttribute('coat',new T.BufferAttribute(coat,4,true))
  geom.setAttribute('brushed',new T.BufferAttribute(brush,4))
  geom.setAttribute('cavity',new T.BufferAttribute(new Uint8Array(count),1,true))
  geom.setAttribute('change',new T.BufferAttribute(new Uint8Array(count*3),3))
  geom.setIndex(new T.BufferAttribute(read(guard.tri,Uint16Array,guard.indices),1))
  const mesh=new T.Mesh(geom,material)
  mesh.frustumCulled=false
  mesh.name='Alloy • '+leg.name
  scene.add(mesh)
  const pos=skin.attributes.position.array,norm=skin.attributes.normal.array
  return ()=>{
    for(let i=0;i<count;i++){
      const k=4*i,h=grid[3*i+2]
      for(let j=0;j<3;j++){
        const a=ids[k]+j,b=ids[k+1]+j,c=ids[k+2]+j,d=ids[k+3]+j
        vertices.array[3*i+j]=weights[k]*(pos[a]+h*norm[a])+weights[k+1]*(pos[b]+h*norm[b])
          +weights[k+2]*(pos[c]+h*norm[c])+weights[k+3]*(pos[d]+h*norm[d])
      }
    }
    vertices.needsUpdate=true
    updateGuardNormals(geom)
  }
}

function legMesh(scene,cache,leg,studio,joint){
  const {manifest,read}=cache
  const {cols,rows,modes}=leg
  const size=rows*cols*3
  const mean=Float32Array.from(read(leg.mean,Int16Array,size),x=>x/4096)
  const basis=Float32Array.from(read(leg.basis,Int16Array,modes*size),x=>x/4096)
  const coeff=read(leg.coeff,Int16Array,manifest.frames*modes)
  const geom=new T.BufferGeometry(),pos=new T.BufferAttribute(mean.slice(),3).setUsage(T.DynamicDrawUsage)
  geom.setAttribute('position',pos)
  const faces=[]
  for(let i=0;i<rows-1;i++)for(let j=0;j<cols;j++){
    const a=i*cols+j,b=i*cols+(j+1)%cols
    faces.push(a,b,b+cols,a,b+cols,a+cols)
  }
  geom.setIndex(faces)
  geom.computeVertexNormals()
  geom.setAttribute('brushed',brushing(leg,read,rows*cols))
  geom.setAttribute('cavity',new T.BufferAttribute(new Uint8Array(rows*cols),1,true))
  for(const [name,n] of [['change',3],['coat',4],['slot',1],['uv',2]])
    geom.setAttribute(name,new T.BufferAttribute(new Uint8Array(rows*cols*n),n))
  const mesh=new T.Mesh(geom,finish(leg.bull,studio))
  mesh.frustumCulled=false
  mesh.name=leg.name
  scene.add(mesh)
  const conform=leg.guard?guardMesh(scene,read,leg,geom,mesh.material):null
  return (a,b,t)=>{
    pos.array.set(mean)
    for(let i=0;i<modes;i++){
      const w=(coeff[a*modes+i]*(1-t)+coeff[b*modes+i]*t)/32767
      if(Math.abs(w)<.00001)continue
      for(let j=0,k=i*size;j<size;j++,k++)pos.array[j]+=w*basis[k]
    }
    pos.needsUpdate=true
    geom.computeVertexNormals()
    const u=7*cols*3,v=u+cols*3/2
    const p=pos.array
    joint.set((p[u]+p[v])*.5,(p[u+1]+p[v+1])*.5,(p[u+2]+p[v+2])*.5,
      .55*Math.hypot(p[u]-p[v],p[u+1]-p[v+1],p[u+2]-p[v+2]))
    if(conform)conform()
  }
}

function grainTexture(){
  let state=91
  const bytes=Uint8Array.from({length:256*256*4},()=>{
    state=(Math.imul(state,1664525)+1013904223)>>>0
    return state>>>24
  })
  const map=new T.DataTexture(bytes,256,256)
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.magFilter=T.LinearFilter
  map.minFilter=T.LinearMipmapLinearFilter
  map.generateMipmaps=true
  map.needsUpdate=true
  return map
}

export function cast(scene,cache,flash){
  const {manifest:m,read,fur}=cache
  const studio={fur,flash,grain:grainTexture(),joints:[[],[]]}
  const tracks=read(m.matrix,Float32Array,m.trackCount*m.frames*12)
  const keys=read(m.keys,Float32Array,m.keyCount*m.frames)
  const camera=read(m.camera,Float32Array,240*7)
  const mat=Array.from({length:m.trackCount},()=>new T.Matrix4())
  const actors=new Map(),paws=new Map(),morphs=[]
  let key=0
  for(const part of m.objects){
    const group=part.delta==null?'bone'+part.matrix:part.name
    if(!actors.has(group))actors.set(group,{part,parts:[],key:part.delta==null?-1:key++})
    const actor=actors.get(group)
    if(part.body!=null)actor.body=mat[part.body]
    actor.parts.push(geometry(part,read))
    if(part.foot)paws.set(part.foot,part.matrix)
  }
  for(const {part,parts,key,body} of actors.values()){
    const material=finish(part.bull,studio,body)
    const mesh=new T.Mesh(parts.length===1?parts[0]:mergeGeometries(parts),material)
    mesh.name=part.name
    mesh.frustumCulled=false
    mesh.matrixAutoUpdate=false
    mesh.matrix=mat[part.matrix]
    scene.add(mesh)
    if(key>=0)morphs.push(material.uniforms.morph)
  }
  const limbs=m.limbs.map(leg=>{
    const joint=new T.Vector4()
    studio.joints[Number(leg.bull)].push(joint)
    return legMesh(scene,cache,leg,studio,joint)
  })
  const feet=Array.from(paws.values(),()=>new T.Vector3())
  const indexes=[...paws.values()]
  const values=new Float32Array(12)
  function pose(frame,blend=1){
    const x=T.MathUtils.clamp(frame-1,0,m.frames-1)
    // A clip's first frame may have a different stance from the common rest pose.
    const a=blend<1?239:Math.floor(x),b=Math.ceil(x),t=blend<1?blend:x-a
    for(let i=0;i<mat.length;i++){
      const off=(i*m.frames+a)*12,offset=(b-a)*12
      for(let j=0;j<12;j++)values[j]=tracks[off+j]*(1-t)+tracks[off+j+offset]*t
      mat[i].set(...values,0,0,0,1)
    }
    for(let j=0;j<morphs.length;j++)morphs[j].value=keys[a*m.keyCount+j]*(1-t)+keys[b*m.keyCount+j]*t
    for(const update of limbs)update(a,b,t)
    for(let j=0;j<feet.length;j++)feet[j].setFromMatrixPosition(mat[indexes[j]])
  }
  return {pose,feet,camera}
}
