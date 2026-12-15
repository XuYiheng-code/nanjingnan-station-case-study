import {useCallback, useEffect, useRef, useState} from 'react';
import {advanceBoundary, applyBoundaryAction, createBoundaryWorld, getBoundaryView, type BoundaryWorld} from './boundarySimulation';
import type {AuthorityFixture, BoundaryAction, BoundaryController, BoundaryFixture} from './boundaryTypes';
import type {SessionConfig} from './sessionConfig';

export default function useBoundaryExperience(config?: SessionConfig, onNewRound?: () => void, onConfigChange?: (patch: Partial<SessionConfig>) => void): BoundaryController {
  const world = useRef(createBoundaryWorld(config?.seed, config?.boundaryFixture, config?.authorityFixture));
  const [view, setView] = useState(() => getBoundaryView(world.current));
  const [paused, setPaused] = useState(false), pauseRef = useRef(false);
  const [speed, setSpeedValue] = useState(config?.speed ?? 1), speedRef = useRef(config?.speed ?? 1);
  const [ready, setReadyValue] = useState(false), readyRef = useRef(false);
  const [message, setMessage] = useState('');
  const checkpoints = useRef<{world: BoundaryWorld; action: BoundaryAction}[]>([]);
  const [checkpointLabels, setCheckpointLabels] = useState<BoundaryController['checkpoints']>([]);
  const archived = useRef<BoundaryWorld | null>(null), replayLog = useRef<BoundaryWorld['commands'] | null>(null);
  const replayIndex = useRef(0), accumulator = useRef(0);
  const publish = useCallback((next: BoundaryWorld) => {
    world.current = next; setView(getBoundaryView(next));
    if (next.time >= 480) {
      pauseRef.current = true; setPaused(true);
      if (!replayLog.current) archived.current = structuredClone(next);
    }
  }, []);
  const act = useCallback((id: BoundaryAction) => {
    if (replayLog.current) {setMessage('正在按原记录重放；从决策点重演后可以改变行动。'); return;}
    const before = world.current, next = applyBoundaryAction(before, id);
    if (next.result.ok) {
      if (checkpoints.current.length < 4) {
        checkpoints.current.push({world: structuredClone(before), action: id});
        setCheckpointLabels(checkpoints.current.map(c => ({at: c.world.time, action: c.action})));
      }
      publish(next.state);
    }
    setMessage(next.result.reason);
  }, [publish]);
  const restart = useCallback((fixture: BoundaryFixture = world.current.fixture, authority: AuthorityFixture = world.current.authorityFixture) => {
    onNewRound?.();
    onConfigChange?.({boundaryFixture: fixture, authorityFixture: authority, speed: 1});
    replayLog.current = null; replayIndex.current = 0; accumulator.current = 0;
    checkpoints.current = []; setCheckpointLabels([]); archived.current = null;
    pauseRef.current = false; setPaused(false); speedRef.current = 1; setSpeedValue(1); setMessage('');
    publish(createBoundaryWorld(world.current.seed, fixture, authority));
  }, [publish, onNewRound, onConfigChange]);
  const replay = useCallback(() => {
    const original = archived.current ?? world.current;
    replayLog.current = structuredClone(original.commands); replayIndex.current = 0; accumulator.current = 0;
    pauseRef.current = false; setPaused(false); speedRef.current = 6; setSpeedValue(6);
    setMessage('按原初始条件与命令重放；当时不知道的信息仍不会提前显示。');
    publish(createBoundaryWorld(original.seed, original.fixture, original.authorityFixture));
  }, [publish]);
  const retry = useCallback((index: number) => {
    const point = checkpoints.current[index];
    if (!point) return;
    onNewRound?.();
    onConfigChange?.({boundaryFixture: point.world.fixture, authorityFixture: point.world.authorityFixture, speed: 1});
    if (world.current.time >= 480) archived.current = structuredClone(world.current);
    replayLog.current = null; accumulator.current = 0; checkpoints.current = checkpoints.current.slice(0, index);
    setCheckpointLabels(checkpoints.current.map(c => ({at: c.world.time, action: c.action})));
    pauseRef.current = false; setPaused(false); speedRef.current = 1; setSpeedValue(1);
    setMessage('已恢复决策前的现场、队伍、请求和当时信息。'); publish(structuredClone(point.world));
  }, [publish, onNewRound, onConfigChange]);
  const tick = useCallback((seconds: number) => {
    let s = world.current;
    for (let i = 0; i < seconds && s.time < 480; i++) {
      while (replayLog.current && replayIndex.current < replayLog.current.length && replayLog.current[replayIndex.current].at <= s.time) {
        const command = replayLog.current[replayIndex.current++];
        const next = applyBoundaryAction(s, command.id);
        if (!next.result.ok) {setMessage('原记录重放未完成，已暂停。'); pauseRef.current = true; setPaused(true); return;}
        s = next.state;
      }
      s = advanceBoundary(s, 1);
    }
    publish(s);
  }, [publish]);
  useEffect(() => {
    let frame = 0, last = performance.now();
    const loop = (now: number) => {
      const dt = Math.min(.12, (now - last) / 1000); last = now;
      if (!pauseRef.current && readyRef.current && world.current.time < 480) {
        accumulator.current += dt * 1.5 * speedRef.current;
        const seconds = Math.floor(accumulator.current);
        if (seconds) {accumulator.current -= seconds; tick(seconds);}
      }
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    const hide = () => {if (document.hidden) {pauseRef.current = true; setPaused(true);}};
    document.addEventListener('visibilitychange', hide);
    return () => {cancelAnimationFrame(frame); document.removeEventListener('visibilitychange', hide);};
  }, [tick]);
  useEffect(() => {
    if (new URLSearchParams(location.search).get('qa') !== '1') return;
    const setPausedForScreenshot = (value: boolean) => {pauseRef.current = value; setPaused(value);};
    (window as any).__BOUNDARY_TEST__ = {getWorld: () => structuredClone(world.current), getView: () => getBoundaryView(world.current), advance: tick, act, restart, retry, replay, setPaused: setPausedForScreenshot};
    (window as any).__THREE_GAME_TEST_HOOKS__ = {
      seed: (seed: number) => {publish(createBoundaryWorld(seed)); return {seed};}, setPausedForScreenshot,
      setState: (name: string) => {
        if (!['active-play', 'coordination-pending', 'debrief'].includes(name)) throw new Error(`Unknown state: ${name}`);
        let s = createBoundaryWorld();
        s = applyBoundaryAction(s, 'confirm').state; s = advanceBoundary(s, 82);
        s = applyBoundaryAction(s, 'persuade').state; s = advanceBoundary(s, 8);
        s = applyBoundaryAction(s, 'guide').state;
        if (name === 'active-play') s = advanceBoundary(s, 20);
        else {s = advanceBoundary(s, 60); s = applyBoundaryAction(s, 'request').state; s = advanceBoundary(s, name === 'debrief' ? 330 : 45);}
        checkpoints.current = []; setCheckpointLabels([]); replayLog.current = null;
        setPausedForScreenshot(true); publish(s); return {state: name};
      },
    };
    return () => {delete (window as any).__BOUNDARY_TEST__; delete (window as any).__THREE_GAME_TEST_HOOKS__;};
  }, [act, restart, retry, replay, tick, publish]);
  return {view, paused, speed, ready, message, checkpoints: checkpointLabels, act, restart, replay, retry,
    setReady: useCallback(() => {readyRef.current = true; setReadyValue(true);}, []),
    togglePause: () => {if (world.current.time >= 480) return; pauseRef.current = !pauseRef.current; setPaused(pauseRef.current);},
    setSpeed: value => {speedRef.current = Math.max(1, Math.min(12, value)); setSpeedValue(speedRef.current);}};
}
