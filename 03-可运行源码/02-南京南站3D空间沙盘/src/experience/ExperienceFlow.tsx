import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import ExperienceApp from './ExperienceApp';
import BoundaryApp from './BoundaryApp';
import SessionLobby from './SessionLobby';
import SessionPreview from './SessionPreview';
import {ScenarioOpening} from './ScenarioStory';
import {SessionRecordsContext} from './SessionRecords';
import {downloadTeachingRecord, type TeachingRecord} from './teachingRecord';
import {defaultSessionConfig, initialSessionConfig, normalizeSessionConfig, writeSessionConfig,
  type PreparationStep, type ScenarioId, type SessionConfig} from './sessionConfig';

type FlowStep = PreparationStep | 'prologue' | 'play';
function initialStep(params: URLSearchParams): FlowStep {
  if (params.get('screen') === 'selection') return 'selection';
  if (params.get('screen') === 'briefing') return 'briefing';
  if (params.get('screen') === 'prologue') return 'prologue';
  if (params.get('qa') === '1') return 'play';
  return params.has('scenario') ? 'briefing' : 'selection';
}
export default function ExperienceFlow() {
  const [config, setConfig] = useState(() => initialSessionConfig(new URLSearchParams(location.search), window.matchMedia('(prefers-reduced-motion: reduce)').matches));
  const [step, setStep] = useState<FlowStep>(() => initialStep(new URLSearchParams(location.search)));
  const [run, setRun] = useState(0);
  const roundCounter = useRef(1);
  const [roundId, setRoundId] = useState('round-1');
  const newRound = useCallback(() => {roundCounter.current += 1; setRoundId(`round-${roundCounter.current}`);}, []);
  const [captureFrozen, setCaptureFrozen] = useState(false);
  const [records, setRecords] = useState<{id: string; record: TeachingRecord}[]>([]);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const register = useCallback((id: string, record: TeachingRecord) => {
    setRecords(previous => {
      const item = {id, record: structuredClone(record)};
      return previous.some(entry => entry.id === id) ? previous.map(entry => entry.id === id ? item : entry) : [...previous, item];
    });
  }, []);
  const setNote = useCallback((id: string, note: string) => setNotes(previous => ({...previous, [id]: note})), []);
  const context = useMemo(() => ({roundId, notes, setNote, record: register}), [roundId, notes, setNote, register]);
  const prepare = useCallback((scenario: ScenarioId) => {
    setConfig(previous => normalizeSessionConfig({...previous, scenario}));
    setStep('briefing');
  }, []);
  const menu = useCallback(() => setStep('selection'), []);
  const updateConfig = useCallback((next: SessionConfig) => setConfig(normalizeSessionConfig(next)), []);
  const persistConfig = useCallback((patch: Partial<SessionConfig>) => setConfig(previous => normalizeSessionConfig({...previous, ...patch})), []);

  useEffect(() => {
    const url = new URL(location.href);
    url.searchParams.set('view', 'experience');
    writeSessionConfig(url, config);
    url.searchParams.set('screen', step);
    if (url.protocol === 'file:') url.hash = 'experience';
    else url.hash = '';
    history.replaceState(null, '', url);
    document.title = `南京南站 · ${step === 'selection' ? '情景选择' : step === 'briefing' ? '任务准备' : step === 'prologue' ? '交班前情' : '协同现场'}`;
  }, [config, step]);
  useEffect(() => {
    if (step === 'play' || new URLSearchParams(location.search).get('qa') !== '1') return;
    const hooks = {
      setPausedForScreenshot: (value: boolean) => setCaptureFrozen(value),
      seed: (seed: number) => {setConfig(previous => normalizeSessionConfig({...previous, seed})); return {seed};},
      setState: (name: string) => {
        if (!['mission-selection', 'task-briefing', 'prologue-parking', 'prologue-boundary'].includes(name)) throw new Error(`Unknown preparation state: ${name}`);
        setConfig(defaultSessionConfig(name === 'mission-selection' || name === 'prologue-parking' ? 'parking-01' : 'boundary-02'));
        setStep(name.startsWith('prologue-') ? 'prologue' : name === 'mission-selection' ? 'selection' : 'briefing');
        return {state: name};
      },
    };
    const globals = window as unknown as Record<string, unknown>;
    globals.__THREE_GAME_TEST_HOOKS__ = hooks;
    return () => {if (globals.__THREE_GAME_TEST_HOOKS__ === hooks) delete globals.__THREE_GAME_TEST_HOOKS__;};
  }, [step]);

  return <SessionRecordsContext.Provider value={context}>
    {step === 'play'
      ? config.scenario === 'parking-01'
        ? <ExperienceApp key={`parking-${run}`} config={config} onConfigChange={persistConfig} onNewRound={newRound} onPrepare={prepare} onMenu={menu}/>
        : <BoundaryApp key={`boundary-${run}`} config={config} onConfigChange={persistConfig} onNewRound={newRound} onPrepare={prepare} onMenu={menu}/>
      : <SessionLobby step={step === 'prologue' ? 'briefing' : step} config={config} onConfig={updateConfig}
        onSelect={prepare}
        onStep={setStep} onStart={() => {newRound();setRun(value => value + 1);setStep('play');}}
        preview={<SessionPreview key={`${config.scenario}-${step === 'prologue' ? 'briefing' : step}`} config={config} step={step === 'prologue' ? 'briefing' : step} frozen={captureFrozen}/>}
        records={records.map(({id, record}) => ({id, scenario: record.scenario, title: record.title,
          conditions: record.conditions, note: notes[id] ?? '', pending: record.pending,
          onExport: () => downloadTeachingRecord(record, notes[id] ?? '')}))}/>
    }
    {step === 'prologue' && <ScenarioOpening scenario={config.scenario} onBack={() => setStep('briefing')}
      onBegin={() => {newRound();setRun(value => value + 1);setStep('play');}}/>}
  </SessionRecordsContext.Provider>;
}
