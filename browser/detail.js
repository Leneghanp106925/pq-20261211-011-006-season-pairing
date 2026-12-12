import {action, e, section, select, table} from './dom.js';
import {surface, paint, caption} from './draw.js';
import {Failure, fetchView, loadTile} from './read.js';
import {inspectPixels} from './pixel-inspection.js';
import {changePanel} from './change-panel.js';

function sensorText(id, item, results) {
  return [id, item.valid + '/' + item.total, item.change ?? '—', results[item.signal] ?? '覆盖不足'];
}

function periodSelect(board, value, choose) {
  const control = select('观测期', 'period', board.periods, value);
  control.querySelector('select').addEventListener('change', event => choose(event.target.value));
  return control;
}

function contrastTable(board, evaluation) {
  const {view} = evaluation;
  return [
    table('图层与现场证据', ['来源', '可对照格', '变化', '信号'], [
      sensorText('区域影像', view.overview, board.outcomes),
      sensorText('细看影像', view.detail, board.outcomes),
      ['地面', '—', '—', board.outcomes[evaluation.sources.ground] ?? '尚未采录'],
    ]),
    e('p', {class: 'explanation'}, board.guidance[evaluation.reason]),
  ];
}

function scopePanel(board, data, pairInfo) {
  const detail = data.scopedEvaluation.view.detail;
  const coverage = data.scopedEvaluation.coverage;
  const names = pairInfo.map(id => board.periods.find(item => item.id === id).label);
  return section('适用范围 · ' + names.join(' 对 '),
    e('p', {}, '共同有效 ' + detail.valid + ' 格，要求覆盖 ' + Math.round(board.minimumCoverage * 100) +
      '%（' + Math.ceil(detail.total * board.minimumCoverage) + ' 格）'),
    e('p', {}, '单侧覆盖不计入：仅 ' + names[0] + ' 有效 ' + detail.onlyFirst +
      ' 格，仅 ' + names[1] + ' 有效 ' + detail.onlySecond + ' 格'),
    e('p', {class: coverage.eligible ? 'confirmed' : 'explanation'},
      (coverage.eligible ? '可计入同一次变化判断 · ' : '面积交叠不足，不能据此签发变化 · ') +
      board.scopeGuidance[coverage.reason]),
    e('p', {class: 'secondary'}, '适用地面记录窗口：第 ' + coverage.startDay + ' 日至第 ' + coverage.endDay + ' 日'));
}

export async function render({board, selected, pair, signal, go}) {
  const data = await fetchView('/api/plot/' + selected.id, signal,
    {sequence: board.sequence, from: pair[0], to: pair[1]});
  const {shape} = data;
  const pairInfo = data.pair;
  const labels = pairInfo.map(id => board.periods.find(item => item.id === id).label);

  // 只请求选定两期的细看瓦片；其他时期的数据不进入这个节点。
  const frames = await Promise.all(pairInfo.map(async (id, index) => {
    let figure;
    try {
      const image = await loadTile('detail', id, shape.x, shape.y, signal);
      const canvas = surface('细看影像 ' + labels[index], image.width, image.height, 'detail-tile');
      paint(canvas, image);
      figure = e('figure', {}, canvas, e('figcaption', {}, labels[index]));
      return {figure, image, id};
    } catch (error) {
      const reason = error instanceof Failure ? '该时期此位置没有细看瓦片（缺测）' : error.message;
      figure = e('figure', {class: 'missing-tile'}, e('p', {class: 'error'}, '细看缺测'),
        e('figcaption', {}, labels[index] + ' · ' + reason));
      return {figure, image: null, id};
    }
  }));

  const images = frames.map(frame => frame.image);
  // 切换任一下拉立即按新的时期对重新读取；start.js 的请求闸口会中止上一对的在途请求，
  // 因此打开图斑到可核对共同有效格为止只保留最终选定两期的细看瓦片。
  const choose = index => value => {
    if (value === pairInfo[1 - index]) return;
    const next = [...pairInfo];
    next[index] = value;
    go({view: 'detail', id: shape.id, from: next[0], to: next[1]});
  };
  const pairPickers = e('div', {class: 'pair-picker'},
    periodSelect(board, pairInfo[0], choose(0)), periodSelect(board, pairInfo[1], choose(1)));

  const visit = data.scopedEvaluation.scope.visit;
  const blocks = [
    pairPickers,
    e('div', {class: 'pair'}, frames.map(frame => frame.figure)),
    scopePanel(board, data, pairInfo),
  ];
  if (images.every(Boolean)) {
    blocks.push(changePanel(images[0], images[1], labels));
    blocks.push(inspectPixels(images[0], images[1], labels));
  }
  blocks.push(
    ...contrastTable(board, data.scopedEvaluation),
    data.review && e('p', {}, '已判读 · ' + board.outcomes[data.review.result]),
    visit
      ? e('p', {}, '窗内地面记录 第 ' + visit.day + ' 日 · ' +
        (visit.confidence === 'direct' ? '直接观察' : '间接观察') + ' · ' + visit.note)
      : e('p', {class: 'error'}, '该时期对时间窗内没有适用的地面记录'),
    e('div', {class: 'actions'},
      action('填写地面记录及判读', () =>
        go({view: 'survey', id: shape.id, from: pairInfo[0], to: pairInfo[1]})),
      action('返回区域图斑', () => go({view: 'map'}))));
  return section(caption(shape), ...blocks);
}
