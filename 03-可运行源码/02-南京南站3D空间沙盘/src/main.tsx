import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import GameApp from './game/GameApp';
import ArchitectureApp from './architecture/ArchitectureApp';
import FinaleApp from './finale/HubApp';
import ExperienceFlow from './experience/ExperienceFlow';
import WorkApp from './WorkApp';
import ShiftApp from './shift-game/ShiftApp';
import './styles.css';
import { presentationConfig } from './presentation';

const params = new URLSearchParams(window.location.search);
const embeddedView = presentationConfig().view;
if (embeddedView) params.set('view', embeddedView);
const isExperience = params.get('view') === 'experience' || window.location.hash === '#experience';
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {params.get('view') === 'shift' || window.location.hash === '#shift' ? <ShiftApp /> : params.get('view') === 'work' || window.location.hash === '#work' ? <WorkApp /> : isExperience ? <ExperienceFlow /> : params.get('view') === 'finale' || window.location.hash === '#finale' ? <FinaleApp /> : params.get('view') === 'cad' ? <App /> : params.get('view') === 'game' ? <GameApp /> : <ArchitectureApp />}
  </StrictMode>,
);
