import {Component, Suspense, useMemo, useState, type ReactNode} from 'react';
import {CircleAlert, LoaderCircle, RotateCcw} from 'lucide-react';
import ExperienceScene from './ExperienceScene';
import BoundaryScene from './BoundaryScene';
import HubScene from '../finale/HubScene';
import {initialDemo} from '../finale/scenario';
import {initialGovernance} from '../finale/governanceTypes';
import {createWorld, getObservation} from './simulation';
import {createBoundaryWorld, getBoundaryView} from './boundarySimulation';
import type {PreparationStep, SessionConfig} from './sessionConfig';
import './session-preview.css';

class PreviewBoundary extends Component<{children: ReactNode; onRetry: () => void}, {failed: boolean}> {
  state = {failed: false};
  static getDerivedStateFromError() {return {failed: true};}
  render() {
    if (!this.state.failed) return this.props.children;
    return <div className="session-preview-status" role="alert"><CircleAlert size={22} aria-hidden="true"/><p>空间预览未载入，任务准备仍可继续。</p>
      <button type="button" onClick={() => {this.setState({failed: false});this.props.onRetry();}}><RotateCcw size={16} aria-hidden="true"/>重试预览</button></div>;
  }
}
const noSelection = () => {};
export default function SessionPreview({config, step, frozen}: {config: SessionConfig; step: PreparationStep; frozen: boolean}) {
  const parking = useMemo(() => getObservation(createWorld(config.seed, config.parkingFixture)), [config.seed, config.parkingFixture]);
  const boundary = useMemo(() => getBoundaryView(createBoundaryWorld(config.seed, config.boundaryFixture, config.authorityFixture)), [config.seed, config.boundaryFixture, config.authorityFixture]);
  const [ready, setReady] = useState(false), [revision, setRevision] = useState(0);
  const stationState = useMemo(initialDemo, []), governance = useMemo(initialGovernance, []);
  return <div className="session-preview" data-preview-ready={ready} data-capture-frozen={frozen} style={{pointerEvents: frozen ? 'none' : undefined}} aria-label="南京南站教学空间预览">
    <PreviewBoundary key={revision} onRetry={() => {setReady(false);setRevision(value => value + 1);}}>
      <Suspense fallback={null}>
        {step === 'selection'
          ? <HubScene view="overview" inspection="default" compactPreview revision={revision} cut={40} running={false} state={stationState} parkingId="P2" metroId="1" transportTab="parking" transportFocus="network" governance={governance} onReady={() => setReady(true)}/>
          : config.scenario === 'parking-01'
            ? <ExperienceScene view={parking} focus="pickup" paused reducedMotion onSelect={noSelection} onReady={() => setReady(true)}/>
            : <BoundaryScene view={boundary} focus="incident" paused reducedMotion onSelect={noSelection} onReady={() => setReady(true)}/>}
      </Suspense>
      {!ready && <div className="session-preview-status" role="status"><LoaderCircle size={22} className="experience-spinner" aria-hidden="true"/><p>正在载入空间预览</p></div>}
    </PreviewBoundary>
  </div>;
}
