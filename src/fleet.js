import * as T from 'three'

const V=T.Vector3
const {sin,cos,PI}=Math
const jade=[.024,1.75,.881],scarlet=[2.5,.082,.042]
const metal=[.082,.112,.172],black=[.014,.019,.042]
const gold=[.425,.232,.106],alloy=[.21,.262,.32]

// A hull is a stack of faceted cross-sections. Bake the distant rim light,
// plating, emissive trenches and lights together so each class costs one draw.
function hull(green,small){
  const xyz=[],rgb=[]
  const paint=green?[.035,.187,.162]:[.264,.047,.061]
  const light=green?jade:scarlet
  function strake(c,z,profile){
    let previous
    for(const [x,y,h,w=h] of profile){
      const edge=[[.42,1],[1,.35],[1,-.48],[.39,-1],[-.42,-1],[-1,-.35],[-1,.48],[-.39,1]]
      const ring=edge.map(([a,b])=>[x,y+a*h,z+b*w])
      if(previous){
        for(let i=0;i<8;i++){
          const j=(i+1)%8
          const brightness=c===light?1:[.93,1.7,1.16,.48,.26,.15,.28,.39][i]
          xyz.push(...previous[i],...ring[i],...ring[j],...previous[i],...ring[j],...previous[j])
          for(let k=0;k<6;k++)rgb.push(...c.map(v=>v*brightness))
        }
      }
      previous=ring
    }
  }
  if(small){
    strake(alloy,0,[[-.6,0,.052],[-.25,0,.125],[.42,.01,.045],[.76,.04,0]])
    for(const s of [-1,1]){
      strake(metal,s*.12,[[-.68,s*.28,0],[-.37,s*.15,.09],[.21,0,.042],[.38,.01,0]])
      strake(light,s*.121,[[-1.38,s*.075,0],[-.43,s*.084,.033],[-.329,s*.076,.042]])
    }
  }else{
    strake(black,0,[[-3.62,.07,.32],[-2,0,.76,1.04],[.39,0,.59,.91],[3.52,.024,.12],[3.71,.08,0]])
    for(const side of [-1,1]){
      const y=side*.31
      strake(paint,0,[[-3.94,side*.66,0],[-3.33,y,.29,.5],[-1.63,y,.51,1.05],[.09,y,.43,.94],[2.33,side*.13,.14,.42],[3.45,0,0]])
      strake(black,side*.48,[[-3.66,y,.23],[-2.97,y,.324],[-1.22,y,0]])
      strake(light,side*.48,[[-3.73,y,.14],[-3.63,y,.19],[-3.61,y,0]])
      if(green){
        // Split bow and a long swept crown.
        strake(metal,0,[[-3.46,side*.32,0],[-2.17,side*.73,.278,.6],[-.6,side*.81,.326,.67],[1.18,side*.63,.229,.41],[3.09,side*.42,.085,.22],[4.77,side*.45,0]])
        strake(paint,.09,[[-3.84,side*1.62,0],[-2.08,side*1.14,.174,.24],[-.3,side*.91,.23,.48],[1.92,side*.57,0]])
        strake(gold,.342,[[-3.74,side*1.58,0],[-1.87,side*1.17,.057],[-.48,side*1.06,0]])
        strake(light,.67,[[-2.45,side*.82,0],[-.737,side*.832,.044],[1.98,side*.486,0]])
        strake(alloy,.035,[[-2.45,side*.89,0],[-1.32,side*1.11,.06],[.27,side*.98,0]])
      }else{
        // Serrated mandibles and an armoured ventral keel.
        strake(metal,0,[[-4.32,side*.98,0],[-2.48,side*.825,.35,.8],[-.28,side*.744,.329,.66],[2.63,side*.276,0]])
        for(let i=0;i<5;i++){
          const x=-3.11+i*.959,j=side*(.86-.08*i)
          strake(i%2?metal:paint,.66,[[x-.912,j+side*(.908-i*.138),0],[x-.25,j,.267,.31],[x+.69,j*.48,.169],[x+1.36,0,0]])
          strake(light,.861,[[x-.36,j*1.158,0],[x+.107,j*.805,.033],[x+.77,j*.4,0]])
        }
        strake(paint,0,[[.42,side*.444,0],[1.38,side*.51,.347,.462],[3.04,side*.473,.22,.365],[4.25,side*.062,0]])
      }
      strake(metal,.841,[[-3.48,y,0],[-2.41,y,.227,.242],[-.12,y,.188,.312],[3.35,y*.54,0]])
      strake(light,1.16,[[-2.93,y,0],[-1.853,y,.027],[2.46,y*.812,.009]])
      for(let i=0;i<6;i++){
        const x=-2.42+i*.622,h=y*(2.2-.131*i)
        strake(i%3?metal:paint,1.18,[[x-.24,h,0],[x,h*.8,.137],[x+.62,y*.6,0]])
        strake(alloy,1.24,[[x-.23,h,0],[x,h*.92,.023],[x+.426,y*.944,0]])
      }
      for(let j=0;j<16;j++){
        const x=j*.292-2.63,dy=y*(1.28+sin(j*53)*.15)
        if(j%6===2)continue
        strake(j%3?light:gold,1.154,[[x,dy,.012],[x+.04+.081*Math.abs(sin(23*j)),dy,.012]])
      }
    }
    strake(metal,1.01,[[-3.17,0,0],[-2.12,0,.203],[-1.74,0,.271],[.531,0,.151],[2.736,0,0]])
    strake(light,1.287,[[-1.62,0,0],[-.815,0,.05],[2.624,0,0]])
    strake(gold,.8,[[.844,.021,0],[1.489,.058,.072],[3.89,.068,0]])
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
  geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
  return geo
}

function flare(scene,color,burst){
  const mesh=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    transparent:true,blending:T.AdditiveBlending,depthWrite:false,
    uniforms:{tone:{value:new V(...color)},level:{value:1},shock:{value:burst}},
    vertexShader:'varying vec2 uv0;void main(){uv0=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`varying vec2 uv0;
      uniform vec3 tone;
      uniform float level;
      uniform bool shock;
      void main(){
        float d=length(uv0);
        float light=exp(-d*4.3)+2.3*exp(-d*d*175.);
        if(shock){
          float rays=sin(atan(uv0.y,uv0.x)*13.+2.*d);
          light+=pow(abs(rays),15.)*exp(-4.2*d);
        }else{
          light+=exp(-abs(uv0.y)*25.-abs(uv0.x)*2.6);
        }
        gl_FragColor=vec4(tone,level*light*(1.-smoothstep(.58,1.,d)));
      }`
  }))
  scene.add(mesh)
  return mesh
}

export function createFleet(scene,mobile){
  const material=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide})
  const matrix=new T.Object3D()
  const fleet=[-1,1].map((side,i)=>{
    const tone=i?scarlet:jade
    const ship=new T.Mesh(hull(!i,false),material)
    ship.scale.x=-side
    scene.add(ship)
    const wings=new T.InstancedMesh(hull(!i,true),material,mobile?4:7)
    wings.frustumCulled=false
    scene.add(wings)
    const drive=flare(scene,tone,false),bolt=flare(scene,tone,false)
    const blast=flare(scene,[2.46,.806,.219],true)
    const origin=new V(),end=new V()
    return (t,lead,impact)=>{
      const phase=t*.185+i*2.3
      ship.position.set(side*(17.24+i*.57+.72*sin(phase))+.52*lead,5.53+.404*cos(phase),-42+2.03*cos(phase))
      ship.rotation.set(-.279+.109*sin(phase),-side*.21,side*(i?.17:.122)+.04*cos(phase))
      origin.set(-3.713,0,0).applyQuaternion(ship.quaternion).multiplyScalar(-side)
      drive.position.copy(ship.position).add(origin)
      drive.position.z+=.87
      drive.scale.set(2.12,.847,1)
      drive.material.uniforms.level.value=.29+.063*sin(t*22+i)+impact*.095
      for(let j=0;j<wings.count;j++){
        const a=(t*(.64+.073*i)+(j<3?0:5.3)+i*2.5)%10.6-3.15
        const n=j%3
        const x=side*(10.9-5.66*a+.936*n)
        const y=4.404+.537*sin(2.12*a+i)+.421*n-(j>=3?.91:0)
        matrix.position.set(x,y,-19-1.619*n-.771*j)
        matrix.rotation.set(.54*sin(t*1.1+j),-side*.31,-side*.18*cos(a*2.12+i))
        matrix.scale.setScalar(.43-.037*n)
        matrix.scale.x*=-side
        matrix.updateMatrix()
        wings.setMatrixAt(j,matrix.matrix)
      }
      wings.instanceMatrix.needsUpdate=true
      const cycle=i?4.367:3.798
      const time=t+i*1.843+.82
      const u=time%cycle,seq=Math.floor(time/cycle)
      origin.set(3.68,0,0).applyQuaternion(ship.quaternion).multiplyScalar(-side).add(ship.position)
      end.set(-side*(11.41+5.27*sin(seq*64.27)),3.73+1.67*cos(seq*8.2),-36)
      bolt.visible=u<1.21
      if(bolt.visible){
        bolt.position.lerpVectors(origin,end,u/1.21)
        bolt.rotation.z=Math.atan2(end.y-origin.y,end.x-origin.x)
        bolt.scale.set(2.75,.099,1)
        bolt.material.uniforms.level.value=.556*sin(PI*u/1.21)
      }
      blast.visible=u>=1.21&&u<1.96
      if(blast.visible){
        const f=(u-1.21)/.75
        blast.position.copy(end)
        blast.rotation.z=f*.211
        blast.scale.setScalar(.85+2.61*Math.sqrt(f))
        blast.material.uniforms.level.value=1.35*(1-f)**3
      }
    }
  })
  return (time,lead,impact)=>fleet.forEach(update=>update(time,lead,impact))
}
