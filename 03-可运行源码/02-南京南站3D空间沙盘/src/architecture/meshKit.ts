import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Material batches retain named building layers for inspection and GLB editing. */
export class MeshKit {
  group = new T.Group();
  batches = new Map<T.Material, T.BufferGeometry[]>();
  constructor(name = 'Architecture') { this.group.name = name; }
  add(g:T.BufferGeometry,m:T.Material,p:T.Vector3Tuple=[0,0,0],r:T.EulerTuple=[0,0,0],s:T.Vector3Tuple=[1,1,1]) {
    g.applyMatrix4(new T.Matrix4().compose(new T.Vector3(...p),new T.Quaternion().setFromEuler(new T.Euler(...r)),new T.Vector3(...s)));
    const list=this.batches.get(m)||[];list.push(g);this.batches.set(m,list);
  }
  box(m:T.Material,x:number,y:number,z:number,w:number,h:number,d:number,ry=0) {this.add(new T.BoxGeometry(w,h,d),m,[x,y,z],[0,ry,0]);}
  pole(m:T.Material,x:number,y:number,z:number,r:number,h:number) {this.add(new T.CylinderGeometry(r,r,h,12),m,[x,y,z]);}
  beam(m:T.Material,a:T.Vector3Tuple,b:T.Vector3Tuple,width:number) {
    const av=new T.Vector3(...a),bv=new T.Vector3(...b),d=bv.clone().sub(av);
    const g=new T.CylinderGeometry(width,width,d.length(),8);g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),d.normalize()));
    this.add(g,m,av.add(bv).multiplyScalar(0.5).toArray());
  }
  finish(){for(const [m,gs] of this.batches){
    const mixed=gs.some(g=>g.index)&&gs.some(g=>!g.index);
    const compatible=mixed?gs.map(g=>g.index?g.toNonIndexed():g):gs;
    const g=mergeGeometries(compatible);new Set([...gs,...compatible]).forEach(g=>g.dispose());
    if(!g)throw new Error(`Geometry merge failed: ${this.group.name}/${m.name}`);
    const mesh=new T.Mesh(g,m);mesh.name=`${this.group.name}_${m.name}`;mesh.castShadow=true;mesh.receiveShadow=true;this.group.add(mesh);
  }return this.group;}
}

export function disposeModel(root:T.Object3D) {
  const geometries=new Set<T.BufferGeometry>(),materials=new Set<T.Material>(),textures=new Set<T.Texture>();
  root.traverse(node=>{if(node instanceof T.Mesh){geometries.add(node.geometry);for(const m of Array.isArray(node.material)?node.material:[node.material]){materials.add(m);for(const v of Object.values(m))if(v instanceof T.Texture)textures.add(v);}}});
  geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());textures.forEach(t=>t.dispose());
}
