import {ArrowLeft, ListTree} from 'lucide-react';
export default function LeaveRun({destination, onCancel, onConfirm}: {destination: 'menu' | 'briefing'; onCancel: () => void; onConfirm: () => void}) {
  return <div className="experience-leave-run">
    <p>本轮尚未结束。返回准备会结束当前轮次，不生成完整结果；已完成的课堂记录仍保留在本次页面。</p>
    <div className="experience-retry-actions">
      <button type="button" className="experience-command" onClick={onCancel}><ArrowLeft size={16} aria-hidden="true"/>保留本轮</button>
      <button type="button" className="experience-command experience-command-secondary" onClick={onConfirm}><ListTree size={16} aria-hidden="true"/>{destination === 'menu' ? '返回情景菜单' : '返回任务准备'}</button>
    </div>
  </div>;
}
