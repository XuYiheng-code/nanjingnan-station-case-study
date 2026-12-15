import {useEffect} from 'react';
import {useThree} from '@react-three/fiber';
import * as T from 'three';
import {HDRLoader} from 'three/addons/loaders/HDRLoader.js';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import skyUrl from '../game/assets/kloppenheim_06_puresky_1k.hdr?url';
import {getMetro, getParking} from './transportData';
import type {HubSceneProps} from './hubTypes';

export type EnvironmentStatus = 'fallback' | 'loaded' | 'failed';
export default function HubLighting({view, parkingId, metroId, onEnvironment}: Pick<HubSceneProps, 'view' | 'parkingId' | 'metroId'> & {onEnvironment?: (status: EnvironmentStatus) => void}) {
  const {gl, scene} = useThree();
  const indoor = ['waiting', 'rail', 'arrival', 'parking', 'metro'].includes(view);
  useEffect(() => {
    const pmrem = new T.PMREMGenerator(gl), room = new RoomEnvironment();
    const fallback = pmrem.fromScene(room, .04); scene.environment = fallback.texture; room.dispose();
    onEnvironment?.('fallback');
    let alive = true, loaded: T.Texture | undefined, target: T.WebGLRenderTarget | undefined;
    new HDRLoader().load(skyUrl, texture => {
      if (!alive) {texture.dispose(); return;}
      loaded = texture; target = pmrem.fromEquirectangular(texture); scene.environment = target.texture; onEnvironment?.('loaded');
    }, undefined, () => {if (alive) onEnvironment?.('failed');});
    return () => {alive = false; loaded?.dispose(); target?.dispose(); fallback.dispose(); pmrem.dispose();};
  }, [gl, scene, onEnvironment]);
  useEffect(() => {scene.environmentIntensity = indoor ? .4 : .45; gl.toneMappingExposure = indoor ? 1 : .96;}, [scene, gl, indoor]);
  const b = getParking(parkingId).bounds!, north = getMetro(metroId).group === 'north';
  const localLights: T.Vector3Tuple[] = view === 'parking' && getParking(parkingId).level === 'underground'
    ? [[b.x, -1.8, b.z + 30], [b.x + 20, -1.8, b.z], [b.x - 20, -1.8, b.z]]
    : view === 'metro' ? north ? [[100, -7.2, -292], [70, -7.2, -292], [40, -7.2, -292]] : [[12, -7.2, 155], [12, -7.2, 125], [12, -7.2, 95]] : [];
  return <>
    <hemisphereLight args={['#e8f0f4', '#96998c', indoor ? .8 : .65]}/>
    <ambientLight intensity={indoor ? .15 : .08}/>
    {localLights.map((p, i) => <pointLight key={i} position={p} intensity={180} distance={35} decay={2} color="#f6f3e9"/>)}
    <directionalLight position={[-170, 390, 270]} intensity={1.85} castShadow shadow-mapSize={[2048, 2048]}
      shadow-camera-left={-480} shadow-camera-right={480} shadow-camera-top={480} shadow-camera-bottom={-480}
      shadow-camera-near={10} shadow-camera-far={1000} shadow-bias={-.0002} shadow-normalBias={.25}/>
    <directionalLight position={[240, 120, -150]} intensity={.45} color="#c9dce4"/>
  </>;
}
