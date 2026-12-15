import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as T from 'three';
import { MeshKit, disposeModel } from './meshKit';
import { ENGINEERING_CALLS, railPose, type RailCall } from './railReplay';

function trainModel(){
  const kit=new MeshKit('Engineering_EMU_NotFleetReplica');
  const shell=new T.MeshStandardMaterial({color:'#f3f5f4',roughness:.35,metalness:.3});
  const glass=new T.MeshStandardMaterial({color:'#18292e',roughness:.18,metalness:.45});
  const stripe=new T.MeshStandardMaterial({color:'#ad2d36',roughness:.4});
  const gear=new T.MeshStandardMaterial({color:'#343a3b',roughness:.8});
  // Clip at the modeled section boundary so whole trains do not pop into/out of view.
  for(const material of [shell,glass,stripe,gear]){
    material.clippingPlanes=[new T.Plane(new T.Vector3(1,0,0),325),new T.Plane(new T.Vector3(-1,0,0),325)];
    material.clipShadows=true;
  }
  for(let i=0;i<8;i++){
    const x=(i-3.5)*24;
    kit.box(shell,x,2.1,0,23,2.7,3.25);
    kit.box(gear,x,.55,0,20,.7,2.5);
    for(const side of [-1,1]){
      kit.box(stripe,x,1.55,side*1.635,22,.25,.025);
      for(let j=-8;j<=8;j+=2.7)kit.box(glass,x+j,2.7,side*1.64,1.8,.65,.04);
      for(const dx of [-10,10])kit.box(gear,x+dx,2.15,side*1.65,.055,2,.04);
    }
    for(const dx of [-7,7])kit.box(gear,x+dx,.35,0,3,.5,2.85);
    if(i<7)kit.box(gear,x+12,1.9,0,1,2.3,2.7);
  }
  for(const side of [-1,1]){
    kit.add(new T.SphereGeometry(1,20,12),shell,[side*95,1.75,0],[0,0,0],[4,1.65,1.6]);
    kit.add(new T.SphereGeometry(1,16,10),glass,[side*96,2.6,0],[0,0,0],[1.6,.45,1.2]);
  }
  const model=kit.finish();model.userData={status:'Engineering geometry only; no verified fleet type, formation or dimensions'};return model;
}
function Train({call,clock}:{call:RailCall;clock:{current:number}}){
  const model=useMemo(trainModel,[]);
  useEffect(()=>()=>disposeModel(model),[model]);
  useFrame(()=>{
    const pose=railPose(call,clock.current);model.visible=pose.visible;
    model.position.set(pose.x,9.42,call.trackZ);model.userData.phase=pose.phase;
  });
  return <primitive object={model}/>;
}
export function RailTraffic({seconds,playing,speed,onTime,visible}:{seconds:number;playing:boolean;speed:number;onTime:(seconds:number)=>void;visible:boolean}){
  const clock=useRef(seconds),report=useRef(0),skipFrame=useRef(false);
  useEffect(()=>{clock.current=seconds;},[seconds]);
  useEffect(()=>{const change=()=>{skipFrame.current=true;};document.addEventListener('visibilitychange',change);return()=>document.removeEventListener('visibilitychange',change);},[]);
  useFrame((_,delta)=>{
    if(document.hidden)return;
    if(skipFrame.current){skipFrame.current=false;return;}
    if(playing)clock.current=Math.min(86400,clock.current+delta*speed);
    report.current+=delta;
    if(report.current>=.1){onTime(clock.current);report.current=0;}
  });
  return <group name="EngineeringTraffic" visible={visible}>{ENGINEERING_CALLS.map(call=><Train key={call.id} call={call} clock={clock}/>)}</group>;
}
