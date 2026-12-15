import {joint,sculpt} from './sculpt.js'

const both=[1,-1]

// Neutral landmarks of the two animals in the reference camera.
export const bullFrame={
  origin:[420,690,0],chest:[464,453,0],neck:[532,411,0],skull:[600,424,0],
  muzzle:[779,532,0],crown:[722,456,67],tip:[785,393,183],
  hip:[238,455,0],shoulder:[489,454,0]
}
export const bearFrame={
  origin:[1252,690,0],chest:[1226,450,0],neck:[1133,391,0],skull:[1055,416,0],
  muzzle:[905,484,0],crown:[962,403,70],tip:[879,453,0],
  hip:[1411,463,0],shoulder:[1240,422,0]
}

function bullTorso({loft,scales,ruff}){
  const trunk=loft('fur',[
    [146,497,0,8,9],[170,496,0,48,60],[235,478,0,84,103],[309,455,0,85,94],
    [375,450,0,97,93],[453,439,0,129,120],[514,430,0,143,129],
    [560,432,0,129,114],[603,446,0,94,94],[627,457,0,31,38]
  ],{vertical:true,sides:48,groove:2})
  ruff(trunk,.04,.96,1900,-.98,15)
  scales(trunk,.42,.98,4,[-1.27,-.75],-.267,.387,18,-.12)
  scales(trunk,.76,.98,2,[-.32,.33],-.24,.46,19,.04)
  scales(trunk,.23,.39,2,[-1.24,-.56],-.198,.49,13,.12)
}

function bearTorso({loft,scales,ruff}){
  const trunk=loft('fur',[
    [994,429,0,33,25],[1039,421,0,84,88],[1095,415,0,123,125],
    [1169,405,0,139,149],[1234,420,0,153,156],[1310,449,0,137,135],
    [1381,466,0,113,111],[1435,471,0,95,99],[1479,476,0,54,64],[1503,483,0,9,15]
  ],{vertical:true,sides:48,groove:2})
  ruff(trunk,.04,.94,4600,.87,28)
  scales(trunk,.038,.753,7,[-1.36,-.93],.168,.298,23,-.2)
  scales(trunk,.073,.41,3,[-.46,.03],.23,.34,16,-.19)
  scales(trunk,.657,.815,2,[-.57],.21,.36,14,.15)
}

function bullFace({loft,oval,scales,ruff}){
  const skull=loft('fur',[
    [551,401,0,28,35],[586,413,0,72,67],[629,432,0,98,100],[665,451,0,98,95],
    [701,471,0,77,80],[732,493,0,58,65],[750,511,0,46,57],[768,532,0,21,37]
  ],{vertical:true,sides:42})
  ruff(skull,.29,.68,370,-1,15)
  scales(skull,.41,.59,2,[.18,.6],-.29,.33,13,-.16)
  loft('fur',[[650,508,0,14,42],[696,534,0,32,63],[728,551,0,32,63],[752,562,0,17,54],[766,562,0,5,39]],{vertical:true})
  loft('nose',[[714,527,0,26,52],[740,528,0,35,69],[766,530,0,30,64],[783,534,0,23,50],
    [790,531,0,15,34],[793,530,0,3,9]],{vertical:true})
  loft('fur',[[651,392,0,19,65],[679,400,0,25,69],[714,436,0,20,59],[751,477,0,21,53],[761,503,0,17,47]],{groove:3})
  loft('paint',[[622,340,0,5,23],[653,351,0,11,45],[684,373,0,9,39],[708,406,0,2,6]])
  for(const s of both){
    oval('nose',[767,520,51*s],19,19,16,.48)
    oval('nose',[778,520,55*s],10,14,10,.65,.05)
    loft('fur',[[682,398,42*s,15],[708,416,55*s,14],[731,453,47*s,12],[758,492,41*s,6]])
    loft('nose',[[682,524,53*s,1],[722,550,60*s,3],[746,560,57*s,2],[770,557,43*s,1]],{shade:.03})
    oval('nose',[702,449,s*75],21,12,10,.45,.09)
    oval('eye',[706,450,s*83],10,5,4,.46)
    loft('fur',[[629,402,87*s,14],[661,417,95*s,21],[686,433,88*s,12],[717,450,78*s,6]])
    loft('plate',[[648,400,84*s,2],[680,419,96*s,11,8],[701,437,88*s,7,6],[723,454,78*s,1]])
    loft('graphite',[[682,455,90*s,1],[699,456,86*s,3],[720,461,73*s,1]])
    // Annular high-tension sockets and two sweeping, independent horns.
    loft('graphite',[[571,389,64*s,28],[593,389,90*s,44],[616,389,107*s,37],[637,387,115*s,22]])
    for(let i=0;i<3;i++){
      const x=597+i*10,z=(99+i*5)*s
      loft(i===2?'chrome':'paint',[[x,389,z,41-i*3],[x+5,388,z+3*s,41-i*3]],{steps:2})
    }
    loft('plasma',[
      [609,389,109*s,26],[651,378,134*s,24],[692,375,152*s,20],[747,390,174*s,14],
      [785,393,183*s,10],[810,379,188*s,8],[817,349,186*s,5],[805,320,175*s,.45]
    ],{sides:30,steps:67})
    const ear=loft('fur',[[615,427,81*s,14],[598,426,141*s,22,12],[571,438,184*s,19,11],[545,443,211*s,2,5]])
    ruff(ear,.23,.84,90,-.81,10)
  }
}

function bearFace({loft,oval,scales,ruff}){
  const skull=loft('fur',[
    [926,431,0,29,44],[944,416,0,49,67],[970,404,0,74,82],[1014,401,0,100,111],
    [1052,403,0,107,115],[1096,408,0,90,102],[1127,404,0,33,49]
  ],{vertical:true,sides:42})
  ruff(skull,.15,.71,780,1,22)
  scales(skull,.433,.74,2,[-1.19,-.79,-.18,.32,.73],.312,.3,14,-.2)
  loft('gum',[[941,476,0,13,27],[963,480,0,32,41],[981,477,0,37,54],[1004,472,0,37,46]],{vertical:true})
  loft('hide',[[886,436,0,18,37],[905,437,0,31,58],[927,430,0,32,67],
    [949,430,0,32,71],[980,445,0,32,62]],{vertical:true})
  loft('nose',[[868,425,0,3,8],[873,425,0,16,30],[881,426,0,23,45],[892,427,0,25,51],
    [903,420,0,23,44],[915,416,0,15,28]],{vertical:true})
  loft('hide',[[901,424,0,10,26],[921,406,0,14,45],[942,409,0,17,56],[961,415,0,13,49]],{groove:2})
  loft('gum',[[898,464,0,6,32],[910,462,0,9,47],[939,457,0,9,55],[967,463,0,11,54]],{vertical:true})
  for(const s of both){
    oval('nose',[880,424,35*s],8,9,11,-.46,.06)
    const ear=oval('fur',[1033,319,77*s],28,28,24,.19)
    ruff(ear,.15,.91,150,1,8)
    oval('nose',[1024,319,91*s],16,16,9,.19,.29)
    const cheek=loft('fur',[[925,427,55*s,4],[958,425,71*s,25,14],
      [984,440,83*s,39,21],[1025,461,83*s,32,16],[1067,491,82*s,2]],{groove:3})
    ruff(cheek,.19,.85,310,1,19)
    scales(cheek,.42,.72,2,[-.49,.12,.84],.43,.46,14,-.21)
    oval('nose',[960,391,s*73],21,13,12,-.48,.08)
    oval('eye',[957,391,s*83],9.2,4.1,4.8,-.54)
    loft('fur',[[936,390,44*s,6],[951,378,68*s,14],[978,360,81*s,20],[1018,348,87*s,14]])
    loft('fur',[[933,393,12*s,6],[944,372,39*s,14],[970,347,67*s,16],[999,328,62*s,6]])
    loft('plate',[[934,395,56*s,1],[950,383,83*s,7,6],[975,361,96*s,11,7],[1010,340,89*s,2]])
    loft('graphite',[[939,402,63*s,1],[961,397,83*s,3],[991,388,102*s,1]])
    loft('nose',[[895,461,32*s,2],[921,458,52*s,5],[949,459,63*s,5],[978,477,63*s,3]],{shade:.23})
    for(let i=0;i<6;i++){
      const x=902+i*12,y=462+Math.abs(2-i)*2,z=s*(30+7*Math.min(i,3))
      const len=[16,14,42,13,10,8][i]
      loft('ivory',[[x,y,z,i===2?10:5],[x+2,y+len*.52,z+2*s,i===2?6:3],[x+9,y+len,z,.28]],{sides:12,steps:10})
    }
  }
  for(const i of [-2,-1,0,1,2]){
    const z=i*10
    loft('ivory',[[899,465,z,5.5],[901,473,z,4.3],[904,477,z,1]],{sides:9,steps:6})
  }
}

function lowerJaw({loft,oval,ruff}){
  const chin=loft('fur',[[921,526,0,4,27],[941,536,0,15,48],[973,530,0,24,60],
    [1009,504,0,30,63],[1040,475,0,19,54]],{vertical:true})
  ruff(chin,.12,.63,340,1,14)
  loft('gum',[[922,521,0,6,31],[944,520,0,9,47],[985,504,0,12,55],[1006,488,0,18,47]],{vertical:true})
  oval('tongue',[970,500,0],34,10,39,-.51)
  for(const i of [-2,-1,0,1,2]){
    const z=i*9
    loft('ivory',[[926,520,z,5],[924,513,z,4],[924,509,z,.7]],{sides:9,steps:6})
  }
  for(const s of both)for(let i=0;i<4;i++){
    const x=927+12*i,y=520-Math.max(0,i-1)*5,z=(29+5*i)*s
    const len=i===1?24:11
    loft('ivory',[[x,y,z,i===1?7:5],[x-4,y-len*.58,z,i===1?5:3],[x-8,y-len,z,.21]],{sides:10,steps:9})
  }
}

function tail({loft,ruff}){
  loft('fur',[[218,403,0,14],[147,412,7,10],[104,391,19,9],[101,356,43,8],[135,321,59,7],[167,306,72,7]],{steps:53,sides:18})
  const tuft=loft('fur',[[154,314,67,6],[177,290,75,15],[171,264,74,18],[147,245,68,12],[113,241,60,1]])
  ruff(tuft,.1,.98,540,-.81,24)
}

export function anatomy(rig,frame,mat,bull){
  const {origin,chest,neck,skull,muzzle,crown,tip}=frame
  const trunk=joint(rig,chest,origin)
  sculpt(trunk,chest,mat,bull?bullTorso:bearTorso)
  const nape=joint(trunk,neck,chest)
  sculpt(nape,neck,mat,({loft,scales,ruff})=>{
    const base=loft('fur',bull?
      [[470,418,0,68,72],[526,417,0,116,122],[584,422,0,97,108],[626,431,0,75,90]]:
      [[1002,415,0,73,81],[1064,410,0,91,104],[1115,409,0,114,121],[1173,426,0,101,108]],
      {vertical:true})
    ruff(base,.03,.99,1430,bull?-.87:.87,bull?16:25)
    scales(base,.21,.68,2,[-1.2,-.64,-.08,.53],bull?-.33:.456,.39,15,bull?-.1:.14)
  })
  const head=joint(nape,skull,neck)
  sculpt(head,skull,mat,bull?bullFace:bearFace)
  const jawPivot=[1003,480,0],tailPivot=[202,410,0]
  const jaw=bull?null:joint(head,jawPivot,skull)
  const whip=bull?joint(trunk,tailPivot,chest):null
  if(jaw)sculpt(jaw,jawPivot,mat,lowerJaw)
  if(whip)sculpt(whip,tailPivot,mat,tail)
  return {trunk,nape,head,jaw,whip,emitter:joint(head,bull?tip:muzzle,skull),
    guard:joint(head,crown,skull),horn:joint(head,tip,skull)}
}
