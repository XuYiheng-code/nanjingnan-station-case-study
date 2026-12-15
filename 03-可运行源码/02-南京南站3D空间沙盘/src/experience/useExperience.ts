import {useCallback, useEffect, useRef, useState} from 'react';
import {advanceWorld, applyAction, createWorld, getObservation, validateAction, SCENARIO, type WorldState} from './simulation';
import {ACTION_FOCUS, type ActionIntent, type ActionResult, type ExperienceController, type FixtureId, type FocusId, type RunMode} from './types';
import type {SessionConfig} from './sessionConfig';

const presentationSteps: {at: number; intent?: ActionIntent; focus: FocusId}[] = [
  {at: 0, focus: 'hub'}, {at: 30, intent: {id: 'inspect'}, focus: 'exit'},
  {at: 165, intent: {id: 'guide'}, focus: 'pickup'}, {at: 285, intent: {id: 'request'}, focus: 'road'},
  {at: 480, intent: {id: 'follow_up'}, focus: 'exit'}, {at: 720, focus: 'hub'},
];

export default function useExperience(config?: SessionConfig, onNewRound?: () => void, onConfigChange?: (patch: Partial<SessionConfig>) => void): ExperienceController {
  const initial = useRef<WorldState>(createWorld(config?.seed, config?.parkingFixture));
  const world = useRef(initial.current), [view, setView] = useState(() => getObservation(initial.current));
  const [paused, setPaused] = useState(false), pausedRef = useRef(false);
  const [speed, setSpeedState] = useState(config?.speed ?? 1), speedRef = useRef(config?.speed ?? 1);
  const [mode, setMode] = useState<RunMode>(config?.mode ?? 'play'), modeRef = useRef<RunMode>(config?.mode ?? 'play');
  const [focus, setFocus] = useState<FocusId>(config?.mode === 'presentation' ? 'hub' : 'pickup');
  const [ready, setReadyState] = useState(false), readyRef = useRef(false);
  const [presentationBeat, setBeat] = useState(0), beatRef = useRef(0);
  const [presentationAuto, setAuto] = useState(config?.mode === 'presentation'), autoRef = useRef(config?.mode === 'presentation');
  const [lastResult, setLastResult] = useState<ActionResult | null>(null);
  const checkpoints = useRef<WorldState[]>([]), archived = useRef<WorldState | null>(null);
  const replayLog = useRef<WorldState['commands'] | null>(null), replayIndex = useRef(0);
  const accumulator = useRef(0);

  const publish = useCallback((s: WorldState) => {
    world.current = s; setView(getObservation(s));
    if (s.time >= s.duration) {
      pausedRef.current = true; setPaused(true);
      if (modeRef.current === 'presentation') {beatRef.current = 5; setBeat(5); setFocus('hub');}
      if (!replayLog.current) archived.current = structuredClone(s);
    }
  }, []);
  const act = useCallback((intent: ActionIntent) => {
    if (replayLog.current && world.current.time < world.current.duration) {
      const result = {ok: false, reason: '正在重放原日志；从决策点重演后可改变行动。'};
      setLastResult(result); return result;
    }
    const before = world.current, next = applyAction(before, intent);
    if (next.result.ok) {
      if (['inspect', 'guide', 'request', 'brief_request', 'entry_fast', 'entry_slow'].includes(intent.id) && checkpoints.current.length < 3) checkpoints.current.push(structuredClone(before));
      publish(next.state);
      setFocus(ACTION_FOCUS[intent.id]);
    }
    setLastResult(next.result);
    return next.result;
  }, [publish]);
  const restart = useCallback((newMode: RunMode = 'play', fixture: FixtureId = world.current.fixture) => {
    onNewRound?.();
    onConfigChange?.({mode: newMode, parkingFixture: fixture, speed: newMode === 'presentation' ? 2 : 1});
    const s = createWorld(world.current.seed, fixture);
    modeRef.current = newMode; setMode(newMode); speedRef.current = newMode === 'presentation' ? 2 : 1; setSpeedState(speedRef.current);
    pausedRef.current = false; setPaused(false); autoRef.current = newMode === 'presentation'; setAuto(autoRef.current);
    beatRef.current = 0; setBeat(0); setFocus(newMode === 'presentation' ? 'hub' : 'pickup');
    checkpoints.current = []; replayLog.current = null; replayIndex.current = 0; accumulator.current = 0; setLastResult(null);
    publish(s);
  }, [publish, onNewRound, onConfigChange]);
  const nextBeat = useCallback(() => {
    const index = Math.min(5, beatRef.current + 1), item = presentationSteps[index];
    autoRef.current = false; setAuto(false);
    let s = advanceWorld(world.current, Math.max(0, item.at - world.current.time));
    if (item.intent && s.time < s.duration) {
      checkpoints.current.push(structuredClone(s));
      const result = applyAction(s, item.intent); s = result.state; setLastResult(result.result);
    }
    beatRef.current = index; setBeat(index); setFocus(item.focus); publish(s);
    pausedRef.current = true; setPaused(true);
  }, [publish]);
  const replay = useCallback(() => {
    const original = archived.current ?? world.current;
    if (!original.commands.length) {restart('play', original.fixture); return;}
    replayLog.current = structuredClone(original.commands); replayIndex.current = 0; accumulator.current = 0;
    modeRef.current = 'play'; setMode('play'); autoRef.current = false; setAuto(false);
    speedRef.current = 6; setSpeedState(6); pausedRef.current = false; setPaused(false);
    setFocus('pickup'); setLastResult({ok: true, reason: '正在按原命令日志重放，同一初始条件与角色信息。'});
    publish(createWorld(original.seed, original.fixture));
  }, [publish, restart]);
  const retryDecision = useCallback((index: number) => {
    const checkpoint = checkpoints.current[index];
    if (!checkpoint) {restart('play'); return;}
    onNewRound?.();
    onConfigChange?.({mode: 'play', parkingFixture: checkpoint.fixture, speed: 1});
    const original = archived.current ?? world.current;
    const nextCommand = original.commands[checkpoint.commands.length];
    if (world.current.time >= world.current.duration) archived.current = structuredClone(world.current);
    modeRef.current = 'play'; setMode('play'); autoRef.current = false; setAuto(false); replayLog.current = null;
    beatRef.current = 0; setBeat(0); accumulator.current = 0; speedRef.current = 1; setSpeedState(1);
    pausedRef.current = false; setPaused(false); checkpoints.current = checkpoints.current.slice(0, index);
    setFocus(nextCommand ? ACTION_FOCUS[nextCommand.id] : 'hub'); setLastResult({ok: true, reason: '已恢复决策前的完整现场、人员和当时信息。'});
    publish(structuredClone(checkpoint));
  }, [publish, restart, onNewRound, onConfigChange]);
  const tick = useCallback((seconds: number) => {
    let s = world.current;
    for (let i = 0; i < seconds && s.time < s.duration; i++) {
      if (replayLog.current) {
        while (replayIndex.current < replayLog.current.length && replayLog.current[replayIndex.current].at <= s.time) {
          const command = replayLog.current[replayIndex.current++];
          s = applyAction(s, command).state;
          setFocus(ACTION_FOCUS[command.id]);
        }
      } else if (modeRef.current === 'presentation' && autoRef.current) {
        const next = presentationSteps[beatRef.current + 1];
        if (next && s.time >= next.at) {
          checkpoints.current.push(structuredClone(s));
          if (next.intent) {const result = applyAction(s, next.intent); s = result.state; setLastResult(result.result);}
          beatRef.current++; setBeat(beatRef.current); setFocus(next.focus);
        }
      }
      s = advanceWorld(s, 1);
    }
    publish(s);
  }, [publish]);
  useEffect(() => {
    let frame = 0, last = performance.now();
    const loop = (now: number) => {
      const dt = Math.min(.12, (now - last) / 1000); last = now;
      if (!pausedRef.current && readyRef.current && world.current.time < SCENARIO.duration) {
        accumulator.current += dt * 1.5 * speedRef.current;
        const seconds = Math.floor(accumulator.current);
        if (seconds > 0) {accumulator.current -= seconds; tick(seconds);}
      }
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    const hide = () => {if (document.hidden) {pausedRef.current = true; setPaused(true);}};
    document.addEventListener('visibilitychange', hide);
    return () => {cancelAnimationFrame(frame); document.removeEventListener('visibilitychange', hide);};
  }, [tick]);
  useEffect(() => {
    if (!new URLSearchParams(location.search).has('qa')) return;
    const api = {
      getView: () => getObservation(world.current), getWorld: () => structuredClone(world.current),
      advance: (seconds: number) => tick(seconds), act, restart, setFocus,
      setPaused: (value: boolean) => {pausedRef.current = value; setPaused(value);},
      retryDecision, nextBeat,
    };
    (window as any).__EXPERIENCE_TEST__ = api;
    (window as any).__THREE_GAME_TEST_HOOKS__ = {
      seed: (seed: number) => {publish(createWorld(seed, world.current.fixture)); return {seed};},
      setPausedForScreenshot: (value: boolean) => {pausedRef.current = value; setPaused(value);},
      setState: (name: string) => {
        if (!['active-play', 'coordination-pending', 'debrief'].includes(name)) throw new Error(`Unknown state: ${name}`);
        let s = createWorld();
        s = applyAction(s, {id: 'inspect'}).state; s = advanceWorld(s, 165);
        s = applyAction(s, {id: 'guide'}).state;
        if (name === 'active-play') s = advanceWorld(s, 60);
        else {s = advanceWorld(s, 135); s = applyAction(s, {id: 'request'}).state; s = advanceWorld(s, name === 'debrief' ? 420 : 75);}
        pausedRef.current = true; setPaused(true); setFocus(name === 'active-play' ? 'pickup' : 'exit'); publish(s);
        return {state: name};
      },
    };
    return () => {delete (window as any).__EXPERIENCE_TEST__; delete (window as any).__THREE_GAME_TEST_HOOKS__;};
  }, [act, restart, publish, tick, retryDecision, nextBeat]);

  return {view, paused, speed, mode, focus, presentationBeat, presentationAuto, lastResult, ready,
    checkAction: intent => replayLog.current && world.current.time < world.current.duration
      ? {ok: false, reason: '正在重放原日志；从决策点重演后可改变行动。'} : validateAction(world.current, intent),
    setReady: useCallback(() => {readyRef.current = true; setReadyState(true);}, []), setFocus, act, restart,
    togglePause: () => {if (world.current.time >= world.current.duration) return; pausedRef.current = !pausedRef.current; setPaused(pausedRef.current);},
    setSpeed: value => {speedRef.current = Math.max(1, Math.min(12, value)); setSpeedState(speedRef.current);},
    nextBeat, setPresentationAuto: value => {autoRef.current = value; setAuto(value); if (value) {pausedRef.current = false; setPaused(false);}},
    replay, retryDecision};
}
