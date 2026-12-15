import { Component, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import GameScene from './GameScene';
import GameHUD from './GameHUD';
import { createGame, stepGame, act } from './simulation';
import { StationAudio } from './audio';
import type { ActionId, CameraMode, GameState, ZoneId } from './types';
import './game.css';

class SceneBoundary extends Component<{children: ReactNode},{failed: boolean}> {
  state={failed:false};
  static getDerivedStateFromError(){return {failed:true};}
  render(){return this.state.failed?<div className="scene-fallback">三维场景未能载入。请刷新页面，或启用浏览器硬件加速。下方决策仍可使用。</div>:this.props.children;}
}

export default function GameApp(){
  const [state,setState]=useState<GameState>(()=>createGame(41));
  const [round,setRound]=useState(0);
  const stateRef=useRef(state);
  const [paused,setPaused]=useState(false);const pausedRef=useRef(false);
  const [speed,setSpeed]=useState(1);const speedRef=useRef(1);
  const [muted,setMuted]=useState(true);const mutedRef=useRef(true);
  const [mode,setMode]=useState<CameraMode>('overview');
  const [zone,setZone]=useState<ZoneId>('parking');
  const [quality,setQuality]=useState<'high'|'low'>(()=>window.innerWidth<700?'low':'high');
  const move=useRef(new Set<string>());const audio=useRef<StationAudio|null>(null);
  const commit=(next:GameState)=>{stateRef.current=next;setState(next);};
  const pause=(next:boolean)=>{pausedRef.current=next;setPaused(next);move.current.clear();audio.current?.setActive(!next&&!mutedRef.current);};
  const action=(id:ActionId)=>{const next=act(stateRef.current,id);if(next!==stateRef.current){commit(next);if(!mutedRef.current)audio.current?.cue('confirm');}};
  const restart=()=>{commit(createGame(stateRef.current.seed));setRound(n=>n+1);pause(false);move.current.clear();};
  useEffect(()=>{
    audio.current=new StationAudio();
    let frame=0,last=performance.now(),accumulator=0;
    const loop=(now:number)=>{
      const dt=Math.min((now-last)/1000,0.15);last=now;
      if(!pausedRef.current&&stateRef.current.status==='playing'){
        accumulator+=dt*speedRef.current;
        while(accumulator>=1){
          accumulator-=1;const prior=stateRef.current,next=stepGame(prior,1);
          commit(next);
          if(!mutedRef.current&&next.logs.length>prior.logs.length)audio.current?.cue(next.logs.at(-1)?.kind==='warning'?'warning':'message');
          if(next.status!=='playing'){accumulator=0;if(!mutedRef.current)audio.current?.cue(next.status==='won'?'win':'lose');break;}
        }
      }else accumulator=0;
      frame=requestAnimationFrame(loop);
    };
    frame=requestAnimationFrame(loop);
    const visibility=()=>{if(document.hidden)pause(true);};
    const blur=()=>move.current.clear();
    document.addEventListener('visibilitychange',visibility);window.addEventListener('blur',blur);
    return()=>{cancelAnimationFrame(frame);document.removeEventListener('visibilitychange',visibility);window.removeEventListener('blur',blur);audio.current?.dispose();};
  },[]);
  useEffect(()=>{
    let wasOpen=false,restore=false;
    const observer=new MutationObserver(()=>{
      const open=!!document.querySelector('dialog[open]');
      if(open===wasOpen)return;
      wasOpen=open;
      if(open){restore=!pausedRef.current;pause(true);}
      else if(restore&&stateRef.current.status==='playing')pause(false);
    });
    observer.observe(document.getElementById('root')!,{subtree:true,childList:true,attributes:true,attributeFilter:['open']});
    return()=>observer.disconnect();
  },[]);
  useEffect(()=>{
    const keys:Record<string,string>={KeyW:'forward',ArrowUp:'forward',KeyS:'back',ArrowDown:'back',KeyA:'left',ArrowLeft:'left',KeyD:'right',ArrowRight:'right'};
    const down=(e:KeyboardEvent)=>{
      if((e.target as HTMLElement).closest('input,textarea,select,dialog')||document.querySelector('dialog[open]'))return;
      if(keys[e.code]){move.current.add(keys[e.code]);e.preventDefault();}
      if(e.repeat)return;
      if(e.code==='Space'&&(e.target as HTMLElement).closest('button,a,summary'))return;
      if(e.code==='Space'){e.preventDefault();pause(!pausedRef.current);}
      if(e.code==='KeyV')setMode(m=>m==='overview'?'street':m==='street'?'follow':'overview');
      if(['Digit1','Digit2','Digit3','Digit4'].includes(e.code))setZone((['arrival','parking','road','service'] as ZoneId[])[Number(e.code.at(-1))-1]);
    };
    const up=(e:KeyboardEvent)=>{if(keys[e.code])move.current.delete(keys[e.code]);};
    window.addEventListener('keydown',down);window.addEventListener('keyup',up);
    return()=>{window.removeEventListener('keydown',down);window.removeEventListener('keyup',up);};
  },[]);
  useEffect(()=>{
    if(!new URLSearchParams(window.location.search).has('qa'))return;
    (window as any).__THREE_GAME_TEST_HOOKS__={
      seed:(seed:number)=>{commit(createGame(seed));setRound(n=>n+1);},
      setPausedForScreenshot:(value:boolean)=>pause(value),
      setState:(name:string)=>{
        let s=createGame(stateRef.current.seed);
        if(name==='active-play') {s=act(s,'verify');for(let i=0;i<18;i++)s=stepGame(s,1);}
        else if(name==='stress') {for(let i=0;i<65;i++)s=stepGame(s,1);}
        else if(name==='won') {
          s=act(s,'verify');
          for(let i=0;i<310&&s.status==='playing';i++){if(s.verified){s=act(s,'guide');s=act(s,'coordinate');if(s.relief!=='active')s=act(s,'relief');}s=stepGame(s,1);}
          if(s.status!=='won')throw new Error('Winning strategy did not reach won');
        }else if(name==='lost'){for(let i=0;i<310&&s.status==='playing';i++)s=stepGame(s,1);if(s.status!=='lost')throw new Error('Baseline did not reach lost');}
        else throw new Error(`Unknown state ${name}`);
        commit(s);setRound(n=>n+1);return {state:name};
      },
      advance:(seconds:number)=>{for(let i=0;i<seconds;i++)commit(stepGame(stateRef.current,1));return stateRef.current;},
      getState:()=>stateRef.current,
      action:(id:ActionId)=>action(id),
      setCamera:(m:CameraMode,z:ZoneId)=>{setMode(m);setZone(z);},
    };
    return()=>{delete (window as any).__THREE_GAME_TEST_HOOKS__;};
  },[]);
  const exportReplay=()=>{
    const data={version:1,title:'南京南站 · 接驳时刻',dataStatus:'teaching-simulation',seed:state.seed,state,exportedAt:new Date().toISOString()};
    const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='nanjing-south-replay.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  return <main className="station-game">
    <div className="game-canvas"><SceneBoundary><GameScene state={state} round={round} paused={paused||state.status!=='playing'} speed={speed} mode={mode} zone={zone} quality={quality} move={move.current} onZone={setZone}/></SceneBoundary></div>
    <GameHUD state={state} paused={paused} speed={speed} muted={muted} cameraMode={mode} zone={zone} quality={quality}
      onAction={action} onPause={()=>pause(!pausedRef.current)} onSpeed={()=>{const next=speed===4?1:speed*2;speedRef.current=next;setSpeed(next);}}
      onMute={()=>{const next=!muted;mutedRef.current=next;setMuted(next);if(!next){void audio.current?.unlock().then(()=>audio.current?.setActive(!pausedRef.current));}else audio.current?.setActive(false);}}
      onCamera={setMode} onZone={setZone} onRestart={restart} onQuality={()=>setQuality(q=>q==='high'?'low':'high')} onExport={exportReplay}
      onMove={(direction,pressed)=>{if(pressed)move.current.add(direction);else move.current.delete(direction);}}/>
  </main>;
}
