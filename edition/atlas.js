import {defaultPair, plots, resolvePair} from '../imagery/region.js';
import {judge, outcomes, pairJudge, scopeGuidance} from '../assessment/explain.js';
import {demand, item, word} from '../assessment/input.js';
import {currentReview, currentVisit, stage} from '../survey/records.js';

export function selectedPlot(state, id) {
  const shape = item(plots, id, '图斑');
  const plot = state.plots[id];
  const status = stage(plot);
  const observation = currentVisit(plot);
  const evaluation = judge(shape, observation);
  return {
    shape, status, revision: plot.revision, observation, evaluation,
    review: currentReview(plot), previousReview: plot.review,
    history: plot.history, visits: plot.visits,
  };
}

// 按选定时期对查看图斑：比较、地面查证与适用范围都对应这一对时期。
export function plotScope(state, id, requested) {
  const shape = item(plots, id, '图斑');
  const pair = resolvePair(requested[0], requested[1]);
  demand(pair, 'invalid_pair', '请选择两个不同的已知观测期', 400);
  const plot = state.plots[id];
  const base = selectedPlot(state, id);
  const scoped = pairJudge(shape, plot.visits, pair);
  return {...base, pair, scope: scoped.scope, scopedEvaluation: scoped};
}

export function summary(state) {
  return Object.keys(plots).map(id => {
    const plot = state.plots[id];
    const review = currentReview(plot);
    return {id, stage: stage(plot), result: review?.result ?? null, revision: plot.revision};
  });
}

function pairLabel(pair) {
  return pair.join('/');
}

function freeze(state, ids, pair) {
  return ids.map(id => {
    const shape = item(plots, id, '图斑');
    const plot = state.plots[id];
    const {review} = selectedPlot(state, id);
    demand(review, 'missing_review', '存在尚未完成判读的图斑', 409, {plot: id});
    const scoped = pairJudge(shape, plot.visits, pair);
    if (!scoped.scope.visit) {
      demand(false, 'pair_without_ground', '时期对时间窗内没有适用的地面记录', 409,
        {plot: id, pair: pairLabel(pair)});
    }
    // 补采范围不能把共同覆盖不足的时期对变成可签发的变化，窗内直接地面观察才可补证。
    if (!scoped.coverage.eligible) {
      demand(scoped.scope.visit.confidence === 'direct', 'pair_ineligible',
        '该时期对共同有效覆盖不足，且无窗内直接地面观察', 409,
        {plot: id, pair: pairLabel(pair), reason: scoped.coverage.reason});
    }
    demand(scoped.result === review.result, 'pair_basis_conflict',
      '现行判读与该时期对的证据不一致', 409, {plot: id, pair: pairLabel(pair)});
    return {
      id, label: shape.label, x: shape.x, y: shape.y, review,
      observation: scoped.scope.visit, evaluation: scoped, pair,
      scopeText: scopeGuidance[scoped.coverage.reason],
    };
  });
}

export function issue(state, input, at) {
  const heading = word(input.heading, '成果标题', 72);
  const author = word(input.author, '发布岗位', 40);
  const ids = input.plots;
  demand(Array.isArray(ids) && ids.length && new Set(ids).size === ids.length,
    'invalid_selection', '须选择不同的、已判读的图斑');
  const pair = input.from === undefined && input.to === undefined
    ? defaultPair
    : resolvePair(input.from, input.to);
  demand(pair, 'invalid_pair', '请选择两个不同的已知观测期', 400);
  const rows = freeze(state, [...ids].sort(), pair);
  const signature = pairLabel(pair) + '|' + rows.map(row => row.id + ':' + row.review.revision).join('|');
  demand(!Object.values(state.editions).some(row => row.signature === signature),
    'already_issued', '这批图斑在该时期对下的这些判读记录已签发', 409);
  const id = 'A-' + String(state.nextEdition++).padStart(3, '0');
  state.editions[id] = structuredClone(
    {id, author, heading, at, rows, signature, basedOn: state.sequence, pair});
  return {edition: id};
}

export function recently(state) {
  return Object.values(state.editions).map(({id, heading, basedOn, rows, at, pair}) => ({
    id, heading, basedOn, count: rows.length, at, pair,
  })).reverse();
}

export function edition(state, id) {
  const {signature, ...data} = item(state.editions, id, '成果');
  return data;
}

export function report(data) {
  const quote = value => {
    const cell = String(value);
    const escaped = /^[=+@\-]/u.test(cell) ? "'" + cell : cell;
    return '"' + escaped.replaceAll('"', '""') + '"';
  };
  return [
    ['成果编号', '图斑', '判读结果', '观测日', '判读记录', '说明', '比较时期', '适用范围'],
    ...data.rows.map(row => [data.id, row.label, outcomes[row.review.result],
      row.observation.day, row.review.revision, row.review.explanation,
      row.pair.join('→'), row.scopeText]),
  ].map(row => row.map(quote).join(',')).join('\r\n') + '\r\n';
}

export function difference(left, right) {
  const before = new Map(left.rows.map(row => [row.id, row]));
  const after = new Map(right.rows.map(row => [row.id, row]));
  const added = right.rows.filter(row => !before.has(row.id)).map(row => row.id);
  const removed = left.rows.filter(row => !after.has(row.id)).map(row => row.id);
  const updated = right.rows.flatMap(row => {
    const previous = before.get(row.id);
    if (!previous || previous.review.revision === row.review.revision) return [];
    return [{id: row.id, label: row.label, old: previous.review.result, current: row.review.result,
      first: previous.observation.day, last: row.observation.day}];
  });
  return {from: left.id, to: right.id, added, removed, updated};
}
