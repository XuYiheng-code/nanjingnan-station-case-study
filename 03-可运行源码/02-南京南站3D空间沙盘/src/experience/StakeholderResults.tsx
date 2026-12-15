import type {BoundaryView} from './boundaryTypes';
import type {Debrief} from './types';
import {REQUEST_LABELS} from './types';
import {BOUNDARY_KNOWLEDGE_LABELS, BOUNDARY_REQUEST_LABELS} from './boundaryTypes';

export function ParkingStakeholderResults({debrief}: {debrief: Debrief}) {
  const last = debrief.history.at(-1);
  return <section className="stakeholder-results" aria-label="各方结果与未完成事项">
    <h3>这轮对各方意味着什么</h3>
    <dl>
      <div><dt>旅客</dt><dd>接上车 {debrief.boardedPassengers} 人；累计等待 {debrief.passengerWaitMinutes.toFixed(1)} 人·分钟。{last ? `结束时还有 ${last.passengerWaiting} 人等待。` : '结束时等待人数缺少记录。'}</dd></div>
      <div><dt>接人司机</dt><dd>完成接送 {debrief.completedTrips} 趟。{last ? `接人区仍有 ${last.pickup} 辆，出口仍有 ${last.exit} 辆排队。` : ''}全场车辆累计等待 {debrief.vehicleWaitMinutes.toFixed(1)} 车·分钟，含外围背景车流，不是接人司机单独的等待。</dd></div>
      <div><dt>交控万物</dt><dd>登记 {debrief.commands.length} 项行动；协调占用 {(debrief.coordinationSeconds / 60).toFixed(1)} 分钟。组织工作不等于道路恢复或合同考核达标。</dd></div>
      <div><dt>执行队伍</dt><dd>累计投入 {debrief.teamMinutes.toFixed(1)} 队·分钟，含行程和回传。到场、服务和核查结果按任务记录分别看。</dd></div>
      <div><dt>道路协作方</dt><dd>{REQUEST_LABELS[debrief.request.status]}。{debrief.request.message}</dd></div>
    </dl>
    <p>数量为教学仿真记录，不是现场测量；未计算经营收益、满意度或某个主体的总分。</p>
  </section>;
}

export function BoundaryStakeholderResults({view}: {view: BoundaryView}) {
  const result = view.result!;
  const last = result.history.at(-1);
  return <section className="stakeholder-results" aria-label="各方结果与未完成事项">
    <h3>这轮对各方意味着什么</h3>
    <dl>
      <div><dt>旅客</dt><dd>完成通行 {result.completed} 人；累计等待 {result.waitMinutes.toFixed(1)} 人·分钟。{last ? `结束时仍有 ${last.waiting} 人等待。` : ''}</dd></div>
      <div><dt>当事人</dt><dd>角色最后掌握：{BOUNDARY_KNOWLEDGE_LABELS[view.knowledge]}。机器线索与占用事实均不能自动变成处罚结论。</dd></div>
      <div><dt>交控万物</dt><dd>登记 {result.commands.length} 项行动；组织核查、劝导与旅客服务，不能代替有权主体的处置。</dd></div>
      <div><dt>执行队伍</dt><dd>累计投入 {result.teamMinutes.toFixed(1)} 队·分钟。巡查与旅客服务分开执行，复核结论以回传报告为准。</dd></div>
      <div><dt>有权主体</dt><dd>{BOUNDARY_REQUEST_LABELS[view.request.status]}。{view.request.message || '本轮没有提交处置请求。'}反馈与独立复核分开记录。</dd></div>
    </dl>
    <p>各方诉求用于课堂分析，不推定当事人违法，也不虚构收入损失、满意度或处罚金额。</p>
  </section>;
}
