export type Decision = 'inspect' | 'dispatch' | 'road' | 'redirect' | 'wait';
export type DemoState = {
  minute: number;
  outside: number;
  pickup: number;
  exit: number;
  downstream: number;
  inspected: boolean;
  dispatchAt: number | null;
  roadAt: number | null;
  roadStatus: 'none' | 'needs-evidence' | 'pending' | 'responded';
  dispatched: boolean;
  redirected: boolean;
  log: string[];
};

export const initialDemo = (): DemoState => ({
  minute: 0, outside: 12, pickup: 13, exit: 15, downstream: 17,
  inspected: false, dispatchAt: null, roadAt: null,
  roadStatus: 'none', dispatched: false, redirected: false,
  log: ['停车场报告：接人区等待增加，出口车流减慢。外围道路情况尚待核实。'],
});

export const limit = (n: number) => Math.max(0, Math.min(24, n));

export function decide(previous: DemoState, action: Decision): DemoState {
  if (previous.minute >= 16) return previous;
  const s: DemoState = { ...previous, log: [...previous.log] };
  let message = '';
  const nextMinute = previous.minute + 2;
  if (action === 'inspect') {
    s.inspected = true;
    message = '现场核验：出口下游道路通行缓慢，离场车辆向车库内回堵。';
  } else if (action === 'dispatch') {
    if (s.dispatchAt === null) {
      s.dispatchAt = nextMinute + 2;
      message = '交控万物在已承接范围内调派引导人员。人员到场前，通行能力不变。';
    } else message = '场内任务已派发，继续催办不会让人员立即到场。';
  } else if (action === 'road') {
    if (!s.inspected) {
      s.roadStatus = 'needs-evidence';
      message = '道路协同接口要求补充位置与现场核验信息；请求暂未进入执行。';
    } else if (s.roadAt === null) {
      s.roadAt = nextMinute + 4;
      s.roadStatus = 'pending';
      message = '已向道路管理方提交带时间、位置和现场依据的请求，等待反馈。';
    } else message = '请求已提交。反馈、执行和道路实际恢复分别计时。';
  } else if (action === 'redirect') {
    s.redirected = true;
    s.outside = limit(s.outside - 5);
    s.pickup = limit(s.pickup + 4);
    message = '加快入口放行使外部入库队列下降，但接人区压力上升；下游道路仍未改变。';
  } else message = '继续观察两分钟，需求波次和下游瓶颈仍在作用。';

  s.minute = nextMinute;
  s.outside = limit(s.outside + 2);
  s.pickup = limit(s.pickup + 1);
  s.downstream = limit(s.downstream + 1);
  s.exit = limit(s.exit + (s.downstream >= 17 ? 2 : 1));

  if (!s.dispatched && s.dispatchAt !== null && nextMinute >= s.dispatchAt) {
    s.dispatched = true;
    s.pickup = limit(s.pickup - 8);
    s.outside = limit(s.outside - 3);
    s.log.push('场内人员到场：接人区和入口压力减轻，出口仍受道路约束。');
  }
  if (s.roadStatus === 'pending' && s.roadAt !== null && nextMinute >= s.roadAt) {
    s.roadStatus = 'responded';
    s.downstream = limit(s.downstream - 5);
    s.exit = limit(s.exit - 3);
    s.log.push('道路方反馈并采取协同行动：下游压力部分缓解，车库出口仍有积压。');
  }
  s.log.push(message);
  return s;
}

export function summary(s: DemoState): string {
  if (s.minute === 0) return '线索出现。场内拥堵可见，外部原因尚未核实。';
  if (s.dispatched && s.roadStatus !== 'responded') return '场内服务已有改善。出口能否疏通，仍取决于外围道路。';
  if (s.roadStatus === 'responded') return '两条协作链均有行动，队列开始回落，但跨界协调有等待成本。';
  if (s.redirected) return '入口队列下降，接人区承压。局部指标改善未必等于整体改善。';
  if (s.roadStatus === 'needs-evidence') return '跨界请求缺少现场依据，暂时无法推进。';
  return '信息、人员与权限分布在不同主体，处置需要时间。';
}
