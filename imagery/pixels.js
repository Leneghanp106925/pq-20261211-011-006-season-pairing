import {across, cell, layers, minimumCoverage, periods, tileWidth} from './region.js';

export const missing = 255;

const drift = {
  terrace: {overview: -22, detail: -27},
  reeds: {overview: 21, detail: 26},
  path: {overview: -16, detail: -13},
  brook: {overview: -16, detail: 18},
  grove: {overview: 2, detail: 4},
};

// 各观测期相对标准漂移量的比例：干期基准、湿期信号偏弱、期末补采期为完整信号。
const driftScale = {dry: 0, early: 0, wet: 0.75, late: 1};

function validIndex(value) {
  return Number.isInteger(value) && value >= 0 && value < across;
}

export function available(layer, period, x, y) {
  if (!layers.includes(layer) || !periods.includes(period) || !validIndex(x) || !validIndex(y)) return false;
  if (layer === 'overview') return true;
  return cell(x, y) !== undefined;
}

function grain(x, y, column, row) {
  return ((x * 1223 + y * 419 + column * 133 + row * 739) ^ (column * row * 511)) % 29 - 14;
}

// 细看层逐期缺测掩码：
// dry 干期完整覆盖；early/wet/late 共用基础缺测格，湿期另有成片缺口，
// 期末补采只补回部分基础缺测格，补回的位置在没有早期对应观测时仍不能配对。
function detailMasked(period, plot, x, column, row) {
  if (period === 'dry') return false;
  const base = (!plot.verifiedDetail && row >= 10) || (column + row + x) % 23 === 0;
  if (base) {
    if (period === 'late' && (column * 3 + row * 5 + x) % 29 < 12) return false;
    return true;
  }
  if (period === 'wet' && column >= 8 && column < 17 && row >= 6 && row < 15) return true;
  return false;
}

export function imageTile(layer, period, x, y) {
  if (!available(layer, period, x, y)) return null;
  const plot = cell(x, y);
  const image = new Uint8Array(tileWidth * tileWidth);
  const scale = driftScale[period];
  for (let row = 0; row < tileWidth; row++) {
    for (let column = 0; column < tileWidth; column++) {
      const index = row * tileWidth + column;
      if (layer === 'detail' && detailMasked(period, plot, x, column, row)) {
        image[index] = missing;
        continue;
      }
      const point = layer === 'overview' ? Math.floor(column / 4) : column;
      const line = layer === 'overview' ? Math.floor(row / 4) : row;
      const base = 114 + x * 9 - y * 7 + grain(x, y, point, line);
      const texture = layer === 'detail' && (column + row) % 4 < 2 ? 7 : 0;
      const delta = plot ? Math.round(drift[plot.id][layer] * scale) : 0;
      image[index] = Math.max(0, Math.min(254, base + texture + delta));
    }
  }
  return image;
}

function compareTiles(first, second) {
  let compared = 0;
  let change = 0;
  let onlyFirst = 0;
  let onlySecond = 0;
  for (let index = 0; index < first.length; index++) {
    const before = first[index];
    const after = second[index];
    const beforeMissing = before === missing;
    const afterMissing = after === missing;
    if (beforeMissing && afterMissing) continue;
    if (beforeMissing || afterMissing) {
      if (beforeMissing) onlySecond++;
      else onlyFirst++;
      continue;
    }
    compared++;
    change += after - before;
  }
  return {
    valid: compared,
    total: first.length,
    onlyFirst,
    onlySecond,
    change: compared ? Number((change / compared).toFixed(2)) : null,
  };
}

// 任一时期瓦片整体缺失时，该图层没有可对照位置。
function emptyStats() {
  return {valid: 0, total: tileWidth * tileWidth, onlyFirst: 0, onlySecond: 0, change: null};
}

export function pairedStatistics(layer, plot, pair = ['early', 'late']) {
  const [fromId, toId] = pair;
  const first = imageTile(layer, fromId, plot.x, plot.y);
  const second = imageTile(layer, toId, plot.x, plot.y);
  if (!first || !second) return emptyStats();
  return compareTiles(first, second);
}

// 时期对的共同有效覆盖：只有两期都覆盖且能对齐的格才计入同一次判断。
export function pairCoverage(layer, plot, pair) {
  const stats = pairedStatistics(layer, plot, pair);
  const ratio = stats.valid / stats.total;
  return {...stats, ratio: Number(ratio.toFixed(4)), eligible: ratio >= minimumCoverage};
}
