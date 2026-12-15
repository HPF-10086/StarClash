import * as T from 'three'

const {sin,cos,PI,hypot}=Math
const {clamp,lerp}=T.MathUtils

// Joint landmarks use the reference illustration's units. Depth is
// measured from the spine. Each rigid assembly has its own local frame.
export function joint(parent,pivot,origin){
  const node=new T.Group()
  node.position.set(pivot[0]-origin[0],origin[1]-pivot[1],pivot[2]-origin[2])
  parent.add(node)
  return node
}

const finishes={
  paint:0,plate:1,graphite:3,chrome:4,plasma:5,eye:6,
  ivory:7,gum:8,tongue:9,hide:10,nose:11,core:12,fur:13
}

// Catmull-Rom through section centres and their two independent muscle radii.
function cubic(a,b,c,d,t){
  return b+.5*t*(c-a+t*(2*a-5*b+4*c-d+t*(3*(b-c)+d-a)))
}
function spine(rows){
  const n=rows.length-1
  const distances=[0]
  for(let i=1;i<=n;i++){
    const [x,y,z]=rows[i],prev=rows[i-1]
    distances.push(distances[i-1]+hypot(x-prev[0],y-prev[1],z-prev[2]))
  }
  const length=distances[n]
  function at(u){
    const pos=clamp(u,0,1)*length
    let i=0
    while(i<n-1&&distances[i+1]<=pos)i++
    const t=(pos-distances[i])/(distances[i+1]-distances[i])
    return rows[i].map((v,k)=>cubic(rows[Math.max(0,i-1)][k],v,rows[i+1][k],rows[Math.min(n,i+2)][k],t))
  }
  return {at,length}
}

export function sculpt(node,pivot,material,build){
  const bull=material.userData.bull
  const xyz=[],uv=[],finish=[],ix=[]
  function vertex(point,kind,shade,u=0,v=0){
    const [x,y,z]=point
    xyz.push(x-pivot[0],pivot[1]-y,z-pivot[2])
    uv.push(u,v)
    finish.push(finishes[kind],shade)
  }
  function face(a,b,c,d){ix.push(a,b,c,c,b,d)}
  // Closed, smoothly varying elliptical sections along the muscle's axis.
  function loft(kind,sections,{sides=28,steps=sections.length*5,vertical=false,shade=1,groove=0}={}){
    const {at}=spine(sections.map(([x,y,z,r,w=r])=>[x,y,z,r,w]))
    function section(u){
      const [x,y,z,a,b]=at(u)
      const l=at(u-.003),h=at(u+.003)
      const dx=h[0]-l[0],dy=h[1]-l[1],dz=h[2]-l[2]
      const r=hypot(dx,dy)||1,v=hypot(r,dz)
      const i=vertical?0:-dy/r,j=vertical?1:dx/r
      const k=vertical?0:-dx*dz/(v*r),m=vertical?0:-dy*dz/(v*r),n=vertical?1:r/v
      return function point(angle,offset=0){
        const p=(Math.max(0,a)+offset)*sin(angle),q=(Math.max(0,b)+offset)*cos(angle)
        return [x+i*p+k*q,y+j*p+m*q,z+n*q]
      }
    }
    const start=xyz.length/3
    for(let s=0;s<=steps;s++){
      const u=s/steps,point=section(u)
      for(let j=0;j<sides;j++){
        const angle=2*PI*j/sides
        const pt=point(angle,groove*sin(6*angle+u*3)*sin(PI*u))
        vertex(pt,kind,shade,u,angle)
        const a=start+s*sides+j,b=a-j+(j+1)%sides
        if(s<steps)face(a,b,a+sides,b+sides)
      }
    }
    for(const end of [0,1]){
      const i=xyz.length/3,base=start+end*steps*sides
      const center=at(end)
      vertex(center,kind,shade,end,0)
      for(let j=0;j<sides;j++){
        const a=base+j,b=base+(j+1)%sides
        if(end)ix.push(i,b,a)
        else ix.push(i,a,b)
      }
    }
    return {section}
  }
  function oval(kind,[x,y,z],rx,ry,rz,tilt=0,shade=1){
    const rows=[]
    for(let i=0;i<=8;i++){
      const a=(i/8-.5)*PI,f=cos(a)
      rows.push([x+rx*sin(a)*cos(tilt),y+rx*sin(a)*sin(tilt),z,ry*f,rz*f])
    }
    return loft(kind,rows,{sides:24,steps:20,shade})
  }
  // A curved shingle follows the underlying cross sections. Turned-down
  // metal lips and a raised centre fold catch the moving key light.
  function plate(base,u,a,span,width,rise,sweep=0,shade=1){
    const U=[0,.11,.32,.6,.84,1],W=bull?[.62,.96,1,.91,.67,.19]:[.32,.71,1,.78,.38,.016]
    const start=xyz.length/3
    for(let i=0;i<U.length;i++){
      const t=U[i],b=u+span*t,angle=a+sweep*t
      const point=base.section(b)
      const offset=rise*(.23+.77*t)
      for(const [side,h] of [[-1,-1],[-1,.62],[-.94,.71],[-.47,.78],[0,1],[.53,.71],[.94,.61],[1,.51],[1,-1]]){
        const theta=angle+side*W[i]*width
        const top=h<0?-3:h*offset
        const p=point(theta,top)
        if(!bull&&Math.abs(span)>.18){
          p[0]+=rise*1.24*t*t
          p[1]-=rise*.86*t*t
        }
        // Keep the material ID constant across each triangle. The two side
        // walls use a separate UV range for the dark metal under the lip.
        vertex(p,'plate',shade*(side<0?1.05:.92),t,h<0?side*1.17:side)
        const idx=xyz.length/3-1
        if(i>0&&(idx-start)%9)face(idx-10,idx-9,idx-1,idx)
      }
    }
    for(const row of [start,start+45]){
      for(let j=1;j<8;j++)ix.push(row,row+j,row+j+1)
    }
  }
  function scales(base,from,to,count,angles,span,width,rise,sweep,seed=0){
    for(let row=0;row<angles.length;row++){
      for(let i=0;i<count;i++){
        const f=sin((i+1)*19.71+row*27.47+seed)
        const u=lerp(from,to,(i+.32*(row%2)+f*.072)/count)
        const theta=angles[row]+.048*f
        for(const side of [1,-1]){
          plate(base,u,side===1?theta:PI-theta,span*(1+.13*f),side*width,rise*(1-.17*f),sweep*side,.9+.15*f)
        }
      }
    }
  }
  // Short tapered locks break up the silhouette without alpha cards.
  function ruff(base,from,to,count,sweep,length){
    for(let i=0;i<count;i++){
      const u=lerp(from,to,(i*.618034)%1)
      const angle=i*2.4,point=base.section(u)
      const root=point(angle,-2)
      const tip=point(angle,4+5*sin(i*6.74))
      const size=length*(.92+.47*cos(i*79))
      tip[0]+=size*sweep
      tip[1]+=size*(.55+.44*sin(angle))
      const a=xyz.length/3,shade=.73+.49*cos(i*5.69)
      vertex(point(angle-.046,-2),'fur',shade*.38)
      vertex([root[0]+size*.39*sweep,root[1]+8*sin(angle)+size*.14,root[2]+8*cos(angle)],'fur',shade*.76)
      vertex(point(angle+.046,-2),'fur',shade*.41)
      vertex(tip,'fur',shade*1.52)
      ix.push(a,a+1,a+3,a+1,a+2,a+3)
    }
  }
  build({loft,oval,plate,scales,ruff})
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  g.setAttribute('finish',new T.Float32BufferAttribute(finish,2))
  g.setIndex(ix)
  g.computeVertexNormals()
  const mesh=new T.Mesh(g,material)
  mesh.castShadow=true
  node.add(mesh)
  return mesh
}

export function enamel(bull){
  return new T.ShaderMaterial({
    side:T.DoubleSide,userData:{bull},
    uniforms:{tint:{value:bull?new T.Color(.016,1,.094):new T.Color(1,.022,.009)},
      time:{value:0},charge:{value:0},impact:{value:0},flash:{value:new T.Vector3()}},
    vertexShader:`
      attribute vec2 finish;
      varying vec3 normalV,eye,world,local;
      varying vec2 p,coat;
      void main(){
        vec4 v=modelViewMatrix*vec4(position,1.);
        normalV=normalMatrix*normal;
        eye=-v.xyz;
        local=position;
        world=(modelMatrix*vec4(position,1.)).xyz;
        p=uv;coat=finish;
        gl_Position=projectionMatrix*v;
      }`,
    fragmentShader:`
      uniform vec3 tint,flash;
      uniform float time,charge,impact;
      varying vec3 normalV,eye,world,local;
      varying vec2 p,coat;
      float hash(vec2 xy){
        vec3 q=fract(vec3(xy.xyx)*vec3(.1031,.103,.0973));
        q+=dot(q,q.yzx+33.33);
        return fract((q.x+q.y)*q.z);
      }
      float noise(vec2 p){
        vec2 i=floor(p),f=fract(p);
        f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
                   mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
      }
      void main(){
        vec3 n=normalize(normalV),V=normalize(eye);
        if(dot(n,V)<0.)n=-n;
        float facing=clamp(dot(n,V),0.,1.);
        float fres=pow(1.-facing,3.);
        vec3 R=reflect(-V,n);
        float signX=tint.r>.5?-1.:1.;
        vec3 L=normalize(vec3(.52*signX,.86,.53));
        vec3 cold=vec3(.42,.68,1.);
        float key=max(0.,dot(n,L));
        float rim=max(0.,dot(n,normalize(vec3(-.38*signX,.79,-.48))));
        float strip=max(0.,dot(n,normalize(vec3(.77*signX,.48,-.37))));
        float spec=pow(max(dot(R,L),0.),69.);
        float k=floor(coat.x+.5);
        vec2 surface=local.xy+local.z*vec2(.39,.27);
        float grain=hash(floor(surface*1.65));
        float dapple=noise(surface*.083);
        vec3 c;
        if(k<2.5){
          // Local UVs on each curved plate keep its seams and edge wear
          // attached to the metal when the shoulder folds over the elbow.
          vec3 metal=mix(vec3(.005,.235,.072),vec3(.52,.008,.015),tint.r);
          float brush=noise(surface*vec2(.073,1.64));
          float polish=.21+.52*grain+.48*brush+.37*dapple;
          float horizon=R.y-.21*R.x+.051*(dapple-.5)+.033*(brush-.5);
          float band=exp(-abs(horizon-.66)*14.);
          float line=exp(-abs(horizon-.43)*64.);
          float sky=smoothstep(.16,.91,R.y);
          float floorBand=exp(-abs(horizon+.42)*21.);
          c=metal*(.019+.097*key+.73*sky+.24*rim+1.17*band+1.33*floorBand)*coat.y*polish;
          c+=mix(cold,metal,.67)*band*polish+spec*vec3(1.26,1.4,1.5)*polish;
          c+=cold*(.39*line+.21*sky*fres+2.13*pow(rim,5.))*polish+metal*fres*1.23;
          c+=(cold+metal)*pow(strip,4.)*.83;
          float wear=noise(vec2(surface.x*.062,(surface.y-.52*surface.x)*.94));
          c+=cold*smoothstep(.849,.983,wear)*(.04+.57*key)*dapple;
          if(k>.5){
            float side=abs(p.y);
            float bevel=smoothstep(.92,.992,side);
            float seam=smoothstep(.014,.059,abs(side-.83));
            float vent=smoothstep(.24,.34,p.x)*(1.-smoothstep(.79,.92,p.x));
            c*=mix(.27,1.,seam)*(.12+.88*smoothstep(.14,.68,p.x));
            c+=bevel*(cold*(.01+.68*rim+.32*key)+.64*metal)*polish;
            c+=tint*(1.08+2.22*charge)*vent*(1.-seam);
            c+=tint*bevel*pow(p.x,2.)*(.43+charge);
            c*=1.-.95*smoothstep(1.,1.064,side);
            float stud=length((vec2(p.x,side)-vec2(.31,.63))*vec2(1.,.79));
            c=mix(c,vec3(.008)+.38*cold*key*smoothstep(.012,.028,stud),1.-smoothstep(.026,.04,stud));
          }
        }else if(k<4.5){
          float chrome=step(3.5,k);
          c=cold*((.019+.067*key+.28*spec+rim*rim*.3)*(.79+grain*.47)+chrome*(.11+.77*key+spec));
          c+=fres*tint*.12;
        }else if(k<5.5){
          // Curved translucent keratin, with the aurora inside the horn.
          float f=noise(surface*.095+vec2(time*.55,0.));
          float vein=pow(.5+.5*sin(26.*f+p.x*28.),12.);
          float rings=smoothstep(.88,1.,cos(p.x*138.))*(1.-smoothstep(.0,.57,p.x));
          c=vec3(.002,.02,.018)+tint*(.015+.09*key+.88*f*f*f+.89*vein+2.7*fres+charge*.84);
          c+=cold*(2.2*spec+.29*rings+rim*rim*1.81)+tint*.33*rings;
          c+=(vec3(.3,.66,.16)+tint)*pow(1.-facing,2.)*.79;
          c+=vec3(.38,1.,.54)*smoothstep(.73,1.,p.x)*(.23+vein);
        }else if(k<6.5){
          c=tint*6.+vec3(.19+.3*key);
        }else if(k<7.5){
          c=vec3(.86,.61,.4)*(.06+.56*key+.36*p.x)*coat.y+cold*(.74*spec+.24*rim);
          c*=.39+.67*smoothstep(.03,.52,p.x);
        }else if(k<9.5){
          c=(k>8.5?vec3(.23,.023,.038):vec3(.052,.003,.005))*(.14+key)+spec*.16;
        }else if(k<10.5||k>12.5){
          // Layer strokes and fine guard hairs in bone space. Broad, muted
          // highlights distinguish the dark coat from the reflective armour.
          vec2 brush=surface;
          brush.y+=.69*signX*brush.x+11.*noise(brush*.044)+2.*sin(brush.x*.13+local.z*.064);
          brush+=grain*.78;
          float fur=noise(brush*vec2(.136,1.64));
          float locks=noise(brush*vec2(.061,.32));
          float strands=pow(.071+.95*fur+.37*locks+.13*grain,3.);
          vec3 roots=mix(vec3(.011,.014,.021),vec3(.043,.013,.007),tint.r);
          if(k<10.5)roots=vec3(.168,.089,.053);
          c=roots*(.088+1.41*key)*(.24+.98*strands+.25*grain)*coat.y;
          c+=cold*(.078*spec+1.07*pow(rim,4.)+.48*pow(strip,4.)+fres*.16)*(.19+.77*strands)*coat.y;
          c+=tint*(.11*pow(max(0.,-n.y),3.)+.29*fres)*(.06+.52*fur)*coat.y;
        }else if(k<11.5){
          c=vec3(.042,.047,.055)*(.23+.6*key)*(.39+grain)*coat.y;
          c+=cold*(.81*spec+.12*fres+.32*rim+.21*strip)*grain*coat.y;
        }else{
          float plasma=noise(surface*.34+time*.86);
          float edge=exp(-47.*abs(facing-.53));
          c=vec3(1.,.038,.002)*(.16+2.5*plasma*plasma+3.*charge+2.6*edge);
          c+=vec3(1.,.43,.021)*pow(facing,12.)*(1.58+charge)*plasma;
        }
        c*=.38+.62*smoothstep(0.,.63,world.y);
        c*=.41+.59*smoothstep(-1.,.62,world.z);
        float hot=impact/(.22+dot(world-flash,world-flash));
        c+=hot*vec3(1.,.57,.21)*(.032+.18*key+.11*fres);
        gl_FragColor=vec4(c,1.);
      }`
  })
}
