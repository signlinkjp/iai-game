import * as THREE from '../vendor/three.module.js';

export const BACK_DRAW_DISTANCE = 0.37;
export const BACK_BLADE = Object.freeze({ bladeLen: 0.35, tsukaLen: 0.225, sori: 0.018 });
export const isBackSword = (kind) => kind === 'backSword';
export const isFan = (kind) => kind === 'leafFan' || kind === 'foldingFan';

// The real right shoulder is used on BOTH seats. Never mirror the weapon to
// the left shoulder just because the screen seat changes.
export function backMount(root, rig) {
  const shoulder = rig.bones.RightArm || rig.bones.RightShoulder;
  if (!shoulder) throw new Error('Back-sword mount requires RightArm');
  root.updateMatrixWorld(true);
  const a = root.worldToLocal(shoulder.getWorldPosition(new THREE.Vector3()));
  a.add(new THREE.Vector3(0.035, 0.13, -0.14));
  const dir = new THREE.Vector3(0.48, -0.86, 0).normalize();
  return { a, b: a.clone().addScaledVector(dir, 0.60) };
}
export function fanMount(root, rig) {
  root.updateMatrixWorld(true);
  const hip = root.worldToLocal(rig.bones.Hips.getWorldPosition(new THREE.Vector3()));
  const a = hip.add(new THREE.Vector3(-0.23, 0.13, 0.24));
  return { a, b: a.clone().add(new THREE.Vector3(-0.08, 0.42, 0.08)) };
}
const material = (color, roughness = .65) => new THREE.MeshStandardMaterial({color, roughness, side: THREE.DoubleSide});
const leafMat = material(0x3f7931), veinMat = material(0x95bb56);
const woodMat = material(0x59412b), paperMat = material(0xdca94c), ribMat = material(0x39241d);
function line(group, a, b, radius, mat) {
  const d=b.clone().sub(a); const mesh=new THREE.Mesh(new THREE.CylinderGeometry(radius,radius,d.length(),6),mat);
  mesh.position.copy(a).add(b).multiplyScalar(.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),d.normalize());
  group.add(mesh);
}
export function buildFan(kind) {
  if (!isFan(kind)) throw new Error('Unsupported fan type: '+kind);
  const g = new THREE.Group(); g.name=kind;
  // Both props share the existing stage grip point (+Y 0.13m from the base).
  if(kind==='leafFan'){
    line(g,new THREE.Vector3(0,0,0),new THREE.Vector3(0,.34,0),.018,woodMat);
    const shape = new THREE.Shape();
    const outline=[[0,.28],[-.20,.38],[-.34,.54],[-.18,.52],[-.35,.72],[-.13,.65],[-.19,.90],[-.045,.77],[0,.98],[.045,.77],[.19,.90],[.13,.65],[.35,.72],[.18,.52],[.34,.54],[.20,.38],[0,.28]];
    outline.forEach(([x,y],i)=>i?shape.lineTo(x,y):shape.moveTo(x,y));
    const mesh=new THREE.Mesh(new THREE.ExtrudeGeometry(shape,{depth:.012,bevelEnabled:false}),leafMat);
    mesh.name='leaf';g.add(mesh);
    for(const x of [-.34,-.19,0,.19,.34]){
      line(g,new THREE.Vector3(0,.31,.014),new THREE.Vector3(x,x===0?.96:Math.abs(x)>.3?.70:.87,.014),.005,veinMat);
    }
  } else {
    const pivot=.08, r=.43, start=-1.0,end=1.0;
    const shape=new THREE.Shape();
    shape.moveTo(0,pivot);
    for(let i=0;i<=32;i++){const a=start+(end-start)*i/32;shape.lineTo(Math.sin(a)*r,pivot+Math.cos(a)*r);}
    shape.lineTo(0,pivot);
    const mesh=new THREE.Mesh(new THREE.ExtrudeGeometry(shape,{depth:.008,bevelEnabled:false}),paperMat);
    mesh.name='paper';g.add(mesh);
    for(let i=0;i<=10;i++){const a=start+(end-start)*i/10;line(g,new THREE.Vector3(0,pivot,.014),new THREE.Vector3(Math.sin(a)*r,pivot+Math.cos(a)*r,.014),.007,ribMat);}
    line(g,new THREE.Vector3(0,0,0),new THREE.Vector3(0,.18,0),.021,woodMat);
  }
  return g;
}

// New bodies are intentionally gated: no borrowing a samurai mesh and calling
// it a finished Hannya/Tengu/Lord/Jester/Shogun. Supply actual rigged assets.
export const NEW_CAST = Object.freeze({
  hannya: Object.freeze({model:'assets/next/hannya.glb',weapon:'hipSword'}),
  tengu: Object.freeze({model:'assets/next/tengu.glb',weapon:'leafFan'}),
  shogun: Object.freeze({model:'assets/next/shogun.glb',weapon:'hipSword'}),
  jester: Object.freeze({model:'assets/next/jester.glb',weapon:'foldingFan'}),
  lord: Object.freeze({model:'assets/next/lord.glb',weapon:'hipSword'})
});
