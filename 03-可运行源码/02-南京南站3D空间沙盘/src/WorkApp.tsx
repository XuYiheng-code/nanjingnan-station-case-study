import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Box, Gamepad2 } from 'lucide-react';
import './work.css';

type Module = 'model' | 'game';

export default function WorkApp() {
  const [module, setModule] = useState<Module>(() => new URLSearchParams(location.search).get('module') === 'game' ? 'game' : 'model');
  const [confirmExit, setConfirmExit] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const origin = useRef(new URL(location.href));
  const source = new URL(origin.current);
  const legacy = origin.current.searchParams.get('edition') === 'legacy';
  source.searchParams.set('view', module === 'model' ? 'finale' : legacy ? 'experience' : 'shift');
  source.searchParams.delete('module');
  source.searchParams.delete('mode');
  source.searchParams.delete('qa');
  source.searchParams.delete('screen');
  source.hash = location.protocol === 'file:' ? (module === 'model' ? 'finale' : legacy ? 'experience' : 'shift') : '';
  if (module === 'game' && legacy) source.searchParams.set('screen', 'selection');

  useEffect(() => {
    const url = new URL(location.href);
    url.searchParams.set('view', 'work');
    url.searchParams.set('module', module);
    url.hash = location.protocol === 'file:' ? 'work' : '';
    history.replaceState(null, '', url);
    document.title = '南京南站 · 案例现场';
  }, [module]);
  useEffect(() => {
    if (confirmExit) dialog.current?.showModal();
  }, [confirmExit]);

  function choose(next: Module) {
    if (next === module) return;
    if (module === 'game' && legacy) setConfirmExit(true);
    else setModule(next);
  }
  function loaded() {
    const document = frame.current?.contentDocument;
    if (!document) return;
    document.addEventListener('click', (event) => {
      const link = (event.target as Element)?.closest('a');
      if (link && new URL(link.href).searchParams.get('view') === 'experience') {
        event.preventDefault();
        setModule('game');
      }
    });
  }

  return <main className="work-app">
    <header className="work-header">
      <a className="work-home" href="https://hubcoord.cn/" title="返回案例网站"><ArrowLeft size={18} /><span>案例网站</span></a>
      <h1>南京南站<span>案例现场</span></h1>
      <nav aria-label="三维案例模块">
        <button aria-pressed={module === 'model'} onClick={() => choose('model')}><Box size={18} />枢纽模型</button>
        <button aria-pressed={module === 'game'} onClick={() => choose('game')}><Gamepad2 size={18} />决策体验</button>
      </nav>
    </header>
    <iframe key={module} ref={frame} className="work-frame" src={source.href} title={module === 'model' ? '南京南站空间、行政区划与主体分工' : legacy ? '南京南站旧版决策体验' : '南京南站自动流动展台'} allow="fullscreen" onLoad={loaded} />
    <dialog ref={dialog} className="work-exit" onClose={() => setConfirmExit(false)}>
      <h2>返回枢纽模型？</h2>
      <p>切换后，当前当班页面将关闭，本轮安排不会保留。可以先完成交班，再返回模型。</p>
      <div><button autoFocus onClick={() => dialog.current?.close()}>继续游戏</button><button onClick={() => { dialog.current?.close(); setModule('model'); }}>返回模型</button></div>
    </dialog>
  </main>;
}
