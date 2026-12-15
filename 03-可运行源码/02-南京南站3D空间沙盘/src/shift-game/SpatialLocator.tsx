import {PARKING,type ParkingFacility} from '../finale/transportData';
import {METRO_FLOW_SPACES} from './flowSpatial';

export type LocatorInfo={label:string;level:string;location:string;contents:string[];connects:string;anchor:readonly [number,number,number]|null};
const px=(x:number)=>120+x*.174;
const pz=(z:number)=>78+z*.155;
const FLOORS=[{id:'roof',name:'屋盖',y:38},{id:'waiting',name:'候车',y:22.4},{id:'rail',name:'站台',y:12.4},{id:'arrival',name:'到达',y:0},{id:'parking',name:'停车',y:-6.2},{id:'metro',name:'地铁',y:-12.2}];

/** Model-space projection, never a cadastral map or an actual navigation plan. */
export default function SpatialLocator({info,parking,parkingGroup=false,layer}:{info:LocatorInfo;parking?:ParkingFacility;parkingGroup?:boolean;layer?:string}){
 const current=layer==='all'?null:layer?layer:info.anchor?FLOORS.reduce((a,b)=>Math.abs(b.y-info.anchor![1])<Math.abs(a.y-info.anchor![1])?b:a).id:null;
 const point=info.anchor;
 return <section className="exhibit-location" aria-label="当前位置与空间连接">
  <div className="exhibit-location-heading"><b>位置</b><span>{info.location}</span></div>
  <svg viewBox="0 0 240 156" role="img" aria-label={`模型平面区位：${info.location}。上北下南，左西右东，位置为模型示意。`}>
   <rect x="3" y="3" width="234" height="150" rx="6" fill="#f2f4ec"/>
   <rect x={px(-348)-2} y={pz(-360)} width="4" height={720*.155} fill="#c9d2c3"/>
   <rect x={px(348)-2} y={pz(-360)} width="4" height={720*.155} fill="#c9d2c3"/>
   <path d={`M${px(-348)} ${pz(-358)}H${px(348)}M${px(-348)} ${pz(358)}H${px(348)}`} fill="none" stroke="#c9d2c3" strokeWidth="4"/>
   <rect x={px(-76)} y={pz(-340)} width={152*.174} height={132*.155} fill="#e3e9db"/>
   <rect x={px(-76)} y={pz(209)} width={152*.174} height={132*.155} fill="#e3e9db"/>
   <rect x={px(-325)} y={pz(-206)} width={650*.174} height={412*.155} fill="#e6dfc9"/>
   {[-167,-84,0,84,167].map(z=><path key={z} d={`M${px(-325)} ${pz(z)}H${px(325)}`} stroke="#c6bea5" strokeWidth=".7"/>)}
   <rect x={px(-78)} y={pz(-208.5)} width={156*.174} height={417*.155} fill="#d7bf87" stroke="#b6a174" strokeWidth=".6"/>
   {Object.entries(METRO_FLOW_SPACES).map(([id,m])=><rect key={id} x={px(m.bounds.x[0])} y={pz(m.bounds.z[0])} width={(m.bounds.x[1]-m.bounds.x[0])*.174} height={(m.bounds.z[1]-m.bounds.z[0])*.155} fill="none" stroke="#648f8d" strokeWidth="1" strokeDasharray="2 2"/>)}
   <path d={`M${px(0)} ${pz(-204)}V${pz(-256)}`} stroke="#648f8d" strokeWidth="1" strokeDasharray="2 2"/>
   {(parkingGroup?PARKING:parking?[parking]:[]).map(p=>{const b=p.bounds;if(!b)return null;const x=px(b.x),z=pz(b.z),dz=p.id==='P1'?-17:p.id==='P2'?17:0;return <g key={p.id}><rect x={px(b.x-b.width/2)} y={pz(b.z-b.depth/2)} width={b.width*.174} height={b.depth*.155} fill="#c0d4c155" stroke="#6f9772" strokeWidth=".8" strokeDasharray={p.level==='underground'?'3 2':undefined}/>{parkingGroup&&<><path d={`M${x} ${z}V${z+dz}`} stroke="#789279" strokeWidth=".6"/><text x={x} y={z+dz+2} textAnchor="middle" className="locator-parking-name">{p.id}</text></>}</g>;})}
   <text x="120" y="10" textAnchor="middle">北 ↑</text><text x="120" y="149" textAnchor="middle">南</text>
   <text x="17" y="79" textAnchor="middle">西</text><text x="223" y="79" textAnchor="middle">东</text>
   <text x="143" y="29">北广场</text><text x="143" y="130">南广场</text>
   <text x="120" y="82" textAnchor="middle" className="locator-building-name">站房</text>
   <text x="48" y="140" textAnchor="middle">江南路</text><text x="191" y="140" textAnchor="middle">六朝路</text>
   {point&&<g className="locator-point"><circle cx={px(point[0])} cy={pz(point[2])} r="7" fill="#49795b22"/><circle cx={px(point[0])} cy={pz(point[2])} r="3.2" fill="#426f51" stroke="#fffef9" strokeWidth="1.1"/></g>}
  </svg>
  <div className="exhibit-level-strip" aria-label={`当前功能层：${info.level}`}>{FLOORS.map(f=><span key={f.id} data-current={f.id===current}>{f.name}</span>)}</div>
  <dl><div><dt>内容</dt><dd>{info.contents.join(' · ')}</dd></div><div><dt>连接</dt><dd>{info.connects}</dd></div></dl>
  <small>{parking||parkingGroup?'停车实框为地面，虚框为地下':'实点：当前区域 · 虚线：地下地铁'}<br/>平面区位与落点按模型示意</small>
 </section>;
}

export function parkingLocator(p:ParkingFacility):LocatorInfo{
 const b=p.bounds;
 return {label:p.id,level:p.level==='surface'?'地面停车':'地下停车',location:p.region,contents:[p.purpose],connects:p.pedestrian,anchor:b?[b.x,b.displayY,b.z]:null};
}

