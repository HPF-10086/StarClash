import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'

async function readBear(){
  const embedded=document.getElementById('bear-v5')
  if(!embedded){
    const response=await fetch('Bear-V5.glb')
    if(!response.ok)throw Error('Bear-V5.glb: HTTP '+response.status)
    return response.arrayBuffer()
  }
  const data=embedded.textContent
  embedded.remove()
  if(Uint8Array.fromBase64)return Uint8Array.fromBase64(data).buffer
  const binary=atob(data),bytes=new Uint8Array(binary.length)
  for(let i=0;i<bytes.length;i++)bytes[i]=binary.charCodeAt(i)
  return bytes.buffer
}

function finish(mat){
  if(mat.name.startsWith('Iris')){
    // The V5 iris uses the red vertex channel as its phosphor mask.
    mat.onBeforeCompile=s=>{
      s.fragmentShader=s.fragmentShader.replace('#include <emissivemap_fragment>',`
        totalEmissiveRadiance=vec3(1.87,.017,.003)*pow(diffuseColor.r,2.);
        diffuseColor.rgb*=.04;
      `)
    }
  }else if(/Vermilion|Scarlet|Garnet|Blackened|Gunmetal|Leather|Rhinarium/.test(mat.name)){
    // The arena lacks the studio's red softboxes behind the overlapping plates.
    if(/Vermilion|Scarlet|Garnet/.test(mat.name))mat.emissive.copy(mat.color).multiplyScalar(.05)
    // Keep the studio finish anchored to pre-skinning coordinates.
    mat.onBeforeCompile=s=>{
      s.vertexShader='varying vec3 localPos;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nlocalPos=position;')
      s.fragmentShader='varying vec3 localPos;\n'+s.fragmentShader.replace('#include <roughnessmap_fragment>',`
        #include <roughnessmap_fragment>
        vec3 a=fract(localPos*vec3(73.,147.,161.));
        a+=dot(a,a.yzx+23.33);
        float grain=fract((a.x+a.y)*a.z)-.5;
        roughnessFactor+=.061*grain;
        diffuseColor.rgb*=1.+grain*.17;
      `)
    }
  }
}

export async function loadBearAsset(bytes){
  if(!bytes)bytes=await readBear()
  if(ArrayBuffer.isView(bytes)){
    const {buffer,byteOffset,byteLength}=bytes
    bytes=byteLength===buffer.byteLength?buffer:buffer.slice(byteOffset,byteOffset+byteLength)
  }
  const gltf=await new GLTFLoader().parseAsync(bytes,'')
  gltf.scene.traverse(o=>{
    if(!o.isMesh)return
    o.frustumCulled=false
    o.castShadow=o.receiveShadow=true
    finish(o.material)
  })
  return gltf
}
