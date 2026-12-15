import {MathUtils, PerspectiveCamera, Vector3} from 'three';

/** Keep centimetre-separated site surfaces distinguishable after orbiting out of a hall. */
export function fitHubDepth(camera:PerspectiveCamera,target:Vector3) {
  const distance=camera.position.distanceTo(target);
  // Above the roof, the nearest geometry is well beyond the near plane. At eye level,
  // retain close inspection clearance regardless of the selected presentation mode.
  const height=Math.max(0,camera.position.y-62);
  const near=MathUtils.clamp(Math.min(distance*.015,height*.12),.12,60);
  const far=Math.max(1800,distance+1800);
  if(Math.abs(camera.near-near)>.005||Math.abs(camera.far-far)>1){
    camera.near=near;camera.far=far;camera.updateProjectionMatrix();
  }
}
