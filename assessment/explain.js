import {defaultPair, periodDays} from '../imagery/region.js';
import {pairCoverage, pairedStatistics} from '../imagery/pixels.js';

const threshold = 10;

export const outcomes = {
  loss: '退化信号',
  gain: '恢复信号',
  stable: '变化不突出',
  unresolved: '需要复核',
};

export function direction(change) {
  if (change <= -threshold) return 'loss';
  if (change >= threshold) return 'gain';
  return 'stable';
}

function sensorsFor(plot, pair) {
  const overview = pairedStatistics('overview', plot, pair);
  const detail = pairCoverage('detail', plot, pair);
  return {
    overview: {...overview, signal: direction(overview.change)},
    detail: {
      ...detail,
      signal: detail.eligible ? direction(detail.change) : null,
      eligible: detail.eligible,
    },
  };
}

export function sensors(plot) {
  return sensorsFor(plot, defaultPair);
}

// 地面记录只有落在所选时期对覆盖的时间窗内才适合作为本次判断依据。
export function scopeVisit(visits, pair) {
  const [fromId, toId] = pair;
  const start = Math.min(periodDays[fromId], periodDays[toId]);
  const end = Math.max(periodDays[fromId], periodDays[toId]);
  const inScope = visits.filter(visit => visit.day >= start && visit.day <= end);
  return {visit: inScope.at(-1) ?? null, start, end};
}

function decide(view, observation) {
  const sources = {
    overview: view.overview.signal,
    detail: view.detail.signal,
    ground: observation?.result ?? null,
  };
  if (!sources.ground) return {result: 'unresolved', reason: 'awaiting_ground', sources, view};
  if (sources.ground !== sources.overview) {
    return {result: 'unresolved', reason: 'ground_conflicts', sources, view};
  }
  if (sources.detail && sources.detail !== sources.ground) {
    return {result: 'unresolved', reason: 'detail_conflicts', sources, view};
  }
  if (!sources.detail && observation.confidence !== 'direct') {
    return {result: 'unresolved', reason: 'low_coverage', sources, view};
  }
  return {result: sources.ground, reason: sources.detail ? 'matched_all' : 'ground_fills_gap', sources, view};
}

export function judge(plot, observation) {
  return decide(sensorsFor(plot, defaultPair), observation);
}

// 按任意允许比较的时期对评估：共同覆盖不足且无适用的直接地面观察时不能签发。
export function pairJudge(plot, visits, pair, chosen = null) {
  const view = sensorsFor(plot, pair);
  const scoped = scopeVisit(visits, pair);
  const observation = chosen ?? scoped.visit;
  const evaluation = decide(view, observation);
  const coverage = {
    pair, eligible: view.detail.eligible,
    startDay: scoped.start, endDay: scoped.end,
    reason: coverageReason(view.detail, scoped.visit),
  };
  return {...evaluation, pair, scope: {...scoped, visit: observation}, coverage};
}

function coverageReason(detail, observation) {
  if (detail.eligible) return 'shared_coverage';
  if (detail.onlySecond > 0 || detail.onlyFirst > 0) return 'supplement_not_counted';
  return 'low_coverage';
}

export const guidance = {
  awaiting_ground: '等待地面资料',
  ground_conflicts: '地面与区域影像不一致',
  detail_conflicts: '细看影像与地面记录冲突',
  low_coverage: '细看覆盖不足，需直接地面观察',
  matched_all: '三种来源一致',
  ground_fills_gap: '细看有缺口，使用直接地面观察补证',
};

export const scopeGuidance = {
  shared_coverage: '两期共同有效格达到签发覆盖要求',
  supplement_not_counted: '补采或单侧覆盖的位置不能计入共同变化判断',
  low_coverage: '两期共同有效格不足，须窗内直接地面观察补证',
};
