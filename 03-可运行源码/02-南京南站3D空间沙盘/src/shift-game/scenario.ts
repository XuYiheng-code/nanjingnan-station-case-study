// Authored teaching parameters, not measured station demand, staffing, or response times.
export const SHIFT_SCENARIO = {
  duration: 240,
  initial: {entry: 9, pickup: 18, exit: 12, road: 17, passengers: 23},
  capacity: {pickup: 32, exit: 26, road: 32},
  travel: {pickup: 10, exit: 20, return: 12, inspection: 16, report: 6},
  service: {entry: .20, pickup: .10, guide: .18, secondGuide: .06, exit: .19, exitGuide: .06, road: .13, cooperativeRoad: .38},
  request: {response: 14, assessment: 20, dispatch: 24, execution: 40, freshness: 80, followupCooldown: 18},
  waves: [0, 65, 145],
  introduction: '你接手南站车库当班。接人区与出口都在排队，两支队伍等待安排。下游道路还没有核查报告。',
  question: '哪项安排改善了场内服务？哪些问题仍需其他主体接续？',
} as const;
