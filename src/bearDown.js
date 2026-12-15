import {Matrix4,Quaternion,Vector3} from 'three'

// Continue from Drop's last frame. Targets stay in V5 model space so the
// planted paws are independent of the fighter's scale, yaw and knockback.
export function collapseBear(model,amount){
  if(amount<=0)return
  model.updateWorldMatrix(true,true)
  const inverse=model.matrixWorld.clone().invert()
  const bones={},positions={},rotations={}
  const local=new Matrix4()
  model.traverse(bone=>{
    if(!bone.isBone)return
    local.multiplyMatrices(inverse,bone.matrixWorld)
    bones[bone.name]=bone
    positions[bone.name]=new Vector3().setFromMatrixPosition(local)
    rotations[bone.name]=new Quaternion().setFromRotationMatrix(local)
  })
  function pose(name,rotation,position){
    const bone=bones[name]
    bone.parent.updateWorldMatrix(true,false)
    local.multiplyMatrices(inverse,bone.parent.matrixWorld).invert()
    if(position)bone.position.copy(position).applyMatrix4(local)
    bone.quaternion.setFromRotationMatrix(local).multiply(rotation).multiply(rotations[name])
  }
  const axis=new Vector3(0,0,1)
  const pitch=angle=>new Quaternion().setFromAxisAngle(axis,angle*amount)
  bones.Pelvis.position.y-=1.405*amount
  pose('Chest',pitch(-.025))
  pose('Neck',pitch(.204))
  pose('Head',pitch(.286))
  pose('Jaw',pitch(-.443))
  pose('Tongue',pitch(-.53))

  function aim(start,end,from,to){
    const rest=positions[end].clone().sub(positions[start]).normalize()
    return new Quaternion().setFromUnitVectors(rest,to.clone().sub(from).normalize())
  }
  function fold(upper,lower,paw,joint,target){
    const start=bones[upper].getWorldPosition(new Vector3()).applyMatrix4(inverse)
    const bend=positions[lower].clone().lerp(joint,amount)
    const tip=positions[paw].clone().lerp(target,amount)
    // Swing the raised elbow around the breastplate before the paw settles.
    if(lower==='ForearmL')bend.z+=1.25*amount*(1-amount)
    pose(upper,aim(upper,lower,start,bend))
    pose(lower,aim(lower,paw,bend,tip),bend)
    pose(paw,new Quaternion(),tip)
  }
  for(const side of ['L','R']){
    const left=side==='L'
    bones['Gaze'+side].scale.multiplyScalar(1-.95*amount)
    pose('Lip'+side,pitch(-.06))
    fold('UpperArm'+side,'Forearm'+side,'Forepaw'+side,
      left?new Vector3(-1.75,.76,1.63):new Vector3(-2.51,.81,-1.58),
      left?new Vector3(-3.31,.573,1.88):new Vector3(-4.05,.4,-1.78))
    fold('Thigh'+side,'Shin'+side,'Hock'+side,
      left?new Vector3(2.19,.47,1.6):new Vector3(.87,.515,-1.47),positions['Hock'+side])
  }
}
