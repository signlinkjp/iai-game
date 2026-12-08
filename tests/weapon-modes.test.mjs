import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../3d-proto/vendor/three.module.js';
import { BACK_BLADE, BACK_DRAW_DISTANCE, backMount, buildFan, NEW_CAST, isFan } from '../3d-proto/js/weapon-modes.js';
import { FIGHTERS, ROSTER } from '../3d-proto/js/fighter-config.js';

test('ninja uses right shoulder on back and a draw distance clearing its short blade',()=>{
  const root=new THREE.Group(), b=new THREE.Bone();
  b.position.set(-.18,1.45,0); root.add(b);
  const m=backMount(root,{bones:{RightArm:b}});
  assert.ok(m.a.z<0 && m.a.x<0 && m.b.y<m.a.y);
  assert.ok(BACK_DRAW_DISTANCE>=BACK_BLADE.bladeLen);
  assert.equal(FIGHTERS.ninja.weapon,'backSword');
});
test('fan props have independent actual 3D geometry, no blade or saya',()=>{
  for(const id of ['leafFan','foldingFan']){
    const g=buildFan(id);
    assert.ok(g.children.length>1);
    let meshes=0;g.traverse(o=>{if(o.isMesh){meshes++;assert.ok(o.geometry.attributes.position.count>0)}assert.doesNotMatch(o.name,/katana|saya/i)});
    assert.ok(meshes>1);
  }
});
test('new cast requires real assets, and pending characters remain hidden',()=>{
  assert.equal(Object.keys(NEW_CAST).length,5);
  assert.equal(NEW_CAST.tengu.weapon,'leafFan');assert.equal(NEW_CAST.jester.weapon,'foldingFan');
  assert.ok(!ROSTER.includes('hannya')&&!ROSTER.includes('tengu')&&!ROSTER.includes('jester'));
  assert.ok(isFan(NEW_CAST.tengu.weapon)&&isFan(NEW_CAST.jester.weapon));
});
