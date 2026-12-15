import * as T from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {Sky} from 'three/addons/objects/Sky.js';
import {CSS2DRenderer,CSS2DObject} from 'three/addons/renderers/CSS2DRenderer.js';
import {buildStation,type LevelId,type Tagged} from './station';
import {buildInterior} from './interior';
import {buildContext} from './context';
import {NORTH,LEVEL,SOURCES,YARDS,PARKING_REGIONS,GEO} from './survey';
import {DRAPE} from './kit';
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js';
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js';
import {GTAOPass} from 'three/addons/postprocessing/GTAOPass.js';
import {OutputPass} from 'three/addons/postprocessing/OutputPass.js';
import './realsite.css';

const host=document.getElementById('stage')!;
const renderer=new T.WebGLRenderer({antialias:true,logarithmicDepthBuffer:location.search.includes('logd'),preserveDrawingBuffer:true});
renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.setSize(host.clientWidth,host.clientHeight);
renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;
renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=.6;renderer.outputColorSpace=T.SRGBColorSpace;
renderer.localClippingEnabled=true;
host.appendChild(renderer.domElement);
const labels=new CSS2DRenderer();labels.setSize(host.clientWidth,host.clientHeight);labels.domElement.className='labels';host.appendChild(labels.domElement);

const scene=new T.Scene();
const camera=new T.PerspectiveCamera(38,host.clientWidth/host.clientHeight,1.5,9000);
const controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;controls.dampingFactor=.08;controls.maxDistance=3200;

// ---------- 天空与日照：南京 11 月下旬 14:30 前后，太阳方位约 215°、高度约 30° ----------
const sky=new Sky();sky.scale.setScalar(20000);scene.add(sky);
const sunDir=(()=>{const az=215*Math.PI/180,el=31*Math.PI/180,A=GEO.rotationDeg.value*Math.PI/180;
  const e=Math.sin(az)*Math.cos(el),n=Math.cos(az)*Math.cos(el);
  return new T.Vector3(e*Math.cos(A)+n*Math.sin(A),Math.sin(el),-n*Math.cos(A)+e*Math.sin(A)).normalize();})();
const su=sky.material.uniforms;su.turbidity.value=4.5;su.rayleigh.value=1.4;su.mieCoefficient.value=.004;su.mieDirectionalG.value=.82;su.sunPosition.value.copy(sunDir);
const pmrem=new T.PMREMGenerator(renderer);
const envScene=new T.Scene();const envSky=new Sky();envSky.scale.setScalar(1000);Object.assign(envSky.material.uniforms.sunPosition.value,sunDir);envSky.material.uniforms.turbidity.value=4.5;envScene.add(envSky);
scene.environment=pmrem.fromScene(envScene as unknown as T.Scene,0,1,2000).texture;scene.environmentIntensity=.2;
scene.fog=new T.Fog('#b9c8d0',1400,5200);

const sun=new T.DirectionalLight('#ffeed6',4.2);sun.position.copy(sunDir).multiplyScalar(1400);sun.castShadow=true;
sun.shadow.mapSize.set(4096,4096);const sc=sun.shadow.camera;sc.left=-760;sc.right=760;sc.top=760;sc.bottom=-760;sc.near=200;sc.far=3200;sun.shadow.bias=-.0002;sun.shadow.normalBias=.35;
scene.add(sun,sun.target);
const hemi=new T.HemisphereLight('#cddde8','#6f675a',.26);scene.add(hemi);
// 室内补光：只照亮室内层（无阴影），模拟天窗与灯光
const interiorFill=new T.DirectionalLight('#fff4e0',.0);interiorFill.position.set(0,100,0);scene.add(interiorFill);

// ---------- 组装模型 ----------
const parts:Tagged[]=[...buildContext(),...buildStation(),...buildInterior()];
const root=new T.Group();root.name='NanjingSouth_RealSite';parts.forEach(p=>{p.group.userData.level=p.level;root.add(p.group);});scene.add(root);

// 实景贴图：Google 正射影像（仅本地，构建产物不含该文件；加载失败时保持自绘材质）
let orthoReady=0;
const loadOrtho=(url:string,key:'orthoA'|'orthoB')=>new T.TextureLoader().load(url,t=>{t.colorSpace=T.SRGBColorSpace;t.anisotropy=renderer.capabilities.getMaxAnisotropy();t.generateMipmaps=true;DRAPE[key].value=t;
  if(++orthoReady===2){const c=document.getElementById('t-sat') as HTMLInputElement;c.disabled=false;c.checked=!location.search.includes('plain');document.getElementById('sat-note')!.textContent='Google 卫星 2024 · 仅本地';applyLevel(current,(document.getElementById('t-sec') as HTMLInputElement).checked,currentAlso);}},
  undefined,()=>{document.getElementById('sat-note')!.textContent='影像未随构建发布';});
loadOrtho('./realsite-ref/google-sat-z18-station-frame.jpg','orthoA');loadOrtho('./realsite-ref/google-sat-z17-station-frame-4km.jpg','orthoB');

// ---------- 标签 ----------
const tagGroup=new T.Group();scene.add(tagGroup);
const tag=(text:string,x:number,y:number,z:number,cls='',level:LevelId|'any'='any')=>{const el=document.createElement('div');el.className=`tag ${cls}`;el.textContent=text;const o=new CSS2DObject(el);o.position.set(x,y,z);o.userData.level=level;tagGroup.add(o);return o;};
tag('北广场',0,4,-330,'big');tag('南广场',0,4,300,'big');tag('北落客平台 +12.4',0,16,-242);tag('南落客平台 +22.4',0,26,212);
YARDS.forEach(y=>tag(y.name,-560,16,y.z,'yard'));
tag('江南路（下穿）',-243,3,-60);tag('六朝路（下穿）',258,3,-60);
tag('高架候车层 +22.4',0,WAITY()+4,-60,'lv','L3');tag('站台层 · 15台28线',-180,17,-20,'lv','L2');tag('到达换乘层 ±0',0,3,60,'lv','L1');
tag('1/3号线站厅（区域推定）',0,-5,0,'lv','B1');tag('6/S1/S3站厅（区域推定）',0,-5,-322,'lv','B1');tag('1/3号线站台 −16.6',0,-13,80,'lv','B2');tag('北组站台（方位待核）',0,-13,-325,'lv','B2');
PARKING_REGIONS.forEach(p=>tag(`${p.id}${p.level==='surface'?' 地面':' 地下'}`,p.x,p.level==='surface'?3:-5,p.z,'park',p.level==='surface'?'any':'B1'));
function WAITY(){return LEVEL.waiting.value;}

// ---------- 视图与层级 ----------
type View={id:string;name:string;pos:[number,number,number];target:[number,number,number];level?:LevelId|'all';section?:boolean;also?:LevelId[];noTags?:boolean};
const VIEWS:View[]=[
  {id:'aerial',name:'城市鸟瞰',pos:[-760,620,980],target:[0,0,0],level:'all'},
  {id:'north',name:'北广场正面',pos:[-60,42,-720],target:[0,24,-200],level:'all',noTags:true},
  {id:'south',name:'南落客平台',pos:[150,38,420],target:[0,28,205],level:'all',noTags:true},
  {id:'throat',name:'西侧咽喉区',pos:[-720,70,160],target:[-200,14,0],level:'all',noTags:true},
  {id:'top',name:'正射校核',pos:[0,1650,1],target:[0,0,0],level:'all'},
  {id:'hall',name:'候车大厅',pos:[-14,29,-178],target:[6,27,20],level:'L3',also:['roof']},
  {id:'platform',name:'站台层',pos:[-292,16.4,-7],target:[40,16,-14],level:'L2',also:['L3','roof']},
  {id:'arrival',name:'到达换乘层',pos:[-150,5.5,-60],target:[0,3,40],level:'L1',also:['L2']},
  {id:'b1',name:'地下一层',pos:[-260,120,-480],target:[0,-8,-120],level:'B1'},
  {id:'b2',name:'地铁站台',pos:[-120,40,-420],target:[0,-16,-120],level:'B2'},
  {id:'section',name:'横剖面',pos:[420,90,-60],target:[0,18,20],level:'all',section:true},
];
const ORDER:LevelId[]=['B2','B1','L1','L2','L3','roof'];
let current:LevelId|'all'='all';let noTags=false;let currentAlso:LevelId[]=[];
const section=new T.Plane(new T.Vector3(-1,0,0),0);
function applyLevel(l:LevelId|'all',useSection=false,also:LevelId[]=[]){
  current=l;currentAlso=also;const idx=l==='all'?99:ORDER.indexOf(l);
  const ortho=orthoReady===2&&(document.getElementById('t-sat') as HTMLInputElement).checked;DRAPE.orthoOn.value=ortho?1:0;
  const fill=(document.getElementById('t-fill') as HTMLInputElement).checked&&!ortho;
  root.children.forEach(g=>{const lv=g.userData.level as LevelId;
    if(l==='all'){g.visible=g.name==='UndergroundBase'?false:g.userData.filler?fill:g.name==='SurfaceParking'?!ortho:true;return;}
    if(g.name==='UndergroundBase'){g.visible=idx<=ORDER.indexOf('B1');return;}
    if(lv==='site'){g.visible=idx>=ORDER.indexOf('L1')&&(g.name==='Roads'||g.name==='ThroatRails'||g.name==='Trees'||(also.length>0&&g.name!=='FillerMassing'));return;}
    g.visible=(ORDER.indexOf(lv)<=idx&&lv!=='roof')||also.includes(lv);});
  const tags=(document.getElementById('t-tag') as HTMLInputElement).checked;
  tagGroup.children.forEach(o=>{const lv=o.userData.level;o.visible=tags&&!noTags&&also.length===0&&(l==='all'?lv==='any':lv===l);});
  renderer.clippingPlanes=useSection?[section]:[];
  const inside=l!=='all';interiorFill.intensity=inside?1.2:0;hemi.intensity=inside?.8:.26;
  document.querySelectorAll<HTMLButtonElement>('[data-level]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.level===l)));
}
let anim:{from:T.Vector3;to:T.Vector3;tf:T.Vector3;tt:T.Vector3;t:number}|null=null;
function go(v:View,instant=false){
  noTags=!!v.noTags;applyLevel(v.level??'all',!!v.section,v.also??[]);
  const to=new T.Vector3(...v.pos),tt=new T.Vector3(...v.target);
  if(instant){camera.position.copy(to);controls.target.copy(tt);controls.update();}
  else anim={from:camera.position.clone(),to,tf:controls.target.clone(),tt,t:0};
  controls.maxPolarAngle=v.level==='B1'||v.level==='B2'||v.level==='L1'||v.level==='L2'||v.level==='L3'?Math.PI*.62:Math.PI*.495;
  document.querySelectorAll<HTMLButtonElement>('[data-view]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.view===v.id)));
  history.replaceState(null,'',`#${v.id}`);
}

// ---------- 界面 ----------
const ui=document.getElementById('panel')!;
ui.innerHTML=`
  <header><h1>南京南站 · 实景重建</h1><p>按卫星正射影像与 OSM 重新定位的站房、股道、道路与各层平面。原型 v0.1 · 2026-11-27</p></header>
  <section><h2>视角</h2><div class="grid">${VIEWS.map(v=>`<button data-view="${v.id}">${v.name}</button>`).join('')}</div></section>
  <section><h2>层级</h2><div class="levels">
    <button data-level="all">全景</button><button data-level="L3">候车层 +22.4</button><button data-level="L2">站台层 +12.4</button>
    <button data-level="L1">到达层 ±0</button><button data-level="B1">地下一层</button><button data-level="B2">地铁站台</button></div></section>
  <section><h2>图层</h2>
    <label><input type="checkbox" id="t-tag" checked> 标签</label>
    <label><input type="checkbox" id="t-fill" checked> 补充体量（非实测，贴图时隐藏）</label>
    <label><input type="checkbox" id="t-sec"> 横剖切（X=0）</label>
    <label><input type="checkbox" id="t-sat" disabled> 实景影像贴图 <small id="sat-note">加载中</small></label>
  </section>
  <details><summary>依据与精度</summary>
    <ul class="legend">
      <li><b class="c-m">实测</b>屋盖 210.6×451.2 m、轴向北偏东 61.7°、两翼与雨棚范围、落客平台位置——卫星正射量取，误差约 ±2 m</li>
      <li><b class="c-o">OSM</b>28 股道、道路、周边建筑高度与用地</li>
      <li><b class="c-d">文献</b>层高 −16.6 / ±0 / +12.4 / +22.4 m，南 8 北 6 柱</li>
      <li><b class="c-e">推定</b>站内扶梯口、闸机、座椅、地下站厅与车库范围，待图纸核对</li>
    </ul>
    <ol class="src">${SOURCES.map(s=>`<li>${s}</li>`).join('')}</ol>
  </details>`;
ui.querySelectorAll<HTMLButtonElement>('[data-view]').forEach(b=>b.onclick=()=>go(VIEWS.find(v=>v.id===b.dataset.view)!));
ui.querySelectorAll<HTMLButtonElement>('[data-level]').forEach(b=>b.onclick=()=>applyLevel(b.dataset.level as LevelId|'all',(document.getElementById('t-sec') as HTMLInputElement).checked));
['t-tag','t-fill','t-sat','t-sec'].forEach(id=>document.getElementById(id)!.addEventListener('change',()=>applyLevel(current,(document.getElementById('t-sec') as HTMLInputElement).checked,currentAlso)));
const compass=document.getElementById('compass')!;

// ---------- 渲染循环 ----------
// 后期：环境光遮蔽（GTAO），给构件交接处和楼板下方加上接触阴影
const composer=new EffectComposer(renderer);composer.addPass(new RenderPass(scene,camera));
const ao=new GTAOPass(scene,camera,host.clientWidth,host.clientHeight);ao.updateGtaoMaterial({radius:6,distanceExponent:1.4,thickness:4,scale:1.1,samples:16});ao.blendIntensity=.85;
const useAO=!location.search.includes('noao');if(useAO)composer.addPass(ao);composer.addPass(new OutputPass());
function resize(){const w=host.clientWidth,h=host.clientHeight;renderer.setSize(w,h);composer.setSize(w,h);labels.setSize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix();}
addEventListener('resize',resize);
const northAngle=Math.atan2(NORTH.x,-NORTH.z);
let last=performance.now();
renderer.setAnimationLoop(now=>{
  const dt=Math.min(.05,(now-last)/1000);last=now;
  if(anim){anim.t=Math.min(1,anim.t+dt/1.6);const k=anim.t<.5?4*anim.t**3:1-(-2*anim.t+2)**3/2;camera.position.lerpVectors(anim.from,anim.to,k);controls.target.lerpVectors(anim.tf,anim.tt,k);if(anim.t>=1)anim=null;}
  controls.update();
  const az=Math.atan2(camera.position.x-controls.target.x,camera.position.z-controls.target.z);
  compass.style.transform=`rotate(${(az-northAngle+Math.PI)*180/Math.PI}deg)`;
  composer.render();labels.render(scene,camera);
});
const start=VIEWS.find(v=>v.id===location.hash.slice(1))??VIEWS[0];go(start,true);
(window as unknown as {__REALSITE__:unknown}).__REALSITE__={scene,camera,controls,go:(id:string,instant=true)=>go(VIEWS.find(v=>v.id===id)!,instant),renderer,applyLevel};
document.body.dataset.ready='1';
