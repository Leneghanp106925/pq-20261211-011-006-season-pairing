import {action, e, form, section, select, table, text} from './dom.js';
import {fetchView} from './read.js';

function fields(board, data, send) {
  const {shape, observation} = data;
  const options = Object.entries(board.outcomes).map(([id, label]) => ({id, label}));
  const visit = form('保存地面观察', input => send('visit', {...input, day: Number(input.day), plot: shape.id}), [
    text('观测日', 'day', {type: 'number', min: 1, max: 31,
      value: Math.min(31, (observation?.day ?? 0) + 1)}),
    select('地面信号', 'result', options.filter(item => item.id !== 'unresolved')),
    select('观察方式', 'confidence', [{id: 'direct', label: '直接观察'}, {id: 'inferred', label: '间接观察'}]),
    text('记录人', 'staff', {maxlength: 40}),
    text('地面说明', 'note', {maxlength: 150}),
  ]);
  const checked = observation && !data.review && form('确认判读', input =>
    send('interpret', {...input, plot: shape.id}), [
    select('判读结果', 'result', options),
    text('判读人', 'author', {maxlength: 40}),
    text('判读说明', 'explanation', {maxlength: 180}),
  ]);
  return [visit, checked];
}

export async function render({board, selected, pair, signal, send, go}) {
  const chosen = selected.from && selected.to ? [selected.from, selected.to] : pair;
  const view = await fetchView('/api/plot/' + selected.id, signal,
    {sequence: board.sequence, from: chosen[0], to: chosen[1]});
  const {shape, status, review, visits, scopedEvaluation} = view;
  const labels = view.pair.map(id => board.periods.find(item => item.id === id).label);
  const windowVisits = visits.filter(item =>
    item.day >= scopedEvaluation.scope.start && item.day <= scopedEvaluation.scope.end);
  return section(shape.label + ' · 地面核验',
    e('p', {}, status),
    e('p', {}, '比较时期 ' + labels.join(' 对 ') + ' · 适用地面记录窗口 第 ' +
      scopedEvaluation.scope.start + ' 日至第 ' + scopedEvaluation.scope.end + ' 日'),
    e('p', {}, '证据指向 ' + board.outcomes[scopedEvaluation.result] + ' · ' +
      board.guidance[scopedEvaluation.reason] + ' · ' +
      board.scopeGuidance[scopedEvaluation.coverage.reason]),
    review && e('p', {class: 'confirmed'}, '本版判读已登记 · ' + review.explanation),
    ...fields(board, view, send),
    windowVisits.length > 0 && table('窗内地面记录', ['日期', '判读信号', '方式', '说明'], windowVisits.map(item =>
      [item.day, board.outcomes[item.result], item.confidence === 'direct' ? '直接' : '间接', item.note])),
    action('返回影像对照', () => go({view: 'detail', id: shape.id, from: view.pair[0], to: view.pair[1]})));
}
