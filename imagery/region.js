export const across = 4;
export const tileWidth = 24;
export const periods = ['dry', 'early', 'wet', 'late'];
export const layers = ['overview', 'detail'];
export const periodNames = {dry: '干期', early: '期初', wet: '湿期', late: '期末'};
export const periodDays = {dry: 1, early: 2, wet: 20, late: 31};
export const defaultPair = ['early', 'late'];
export const minimumCoverage = 0.75;

const plot = (id, label, x, y, verifiedDetail) => ({id, label, x, y, verifiedDetail});
export const plots = {
  terrace: plot('terrace', '梯田北缘', 1, 1, true),
  reeds: plot('reeds', '芦苇浅滩', 2, 1, true),
  path: plot('path', '砂砾缓坡', 0, 2, false),
  brook: plot('brook', '沟谷东段', 3, 2, true),
  grove: plot('grove', '苗木带', 2, 3, true),
};

export function cell(x, y) {
  return Object.values(plots).find(plot => plot.x === x && plot.y === y);
}

export function isPeriod(id) {
  return periods.includes(id);
}

// 允许比较的时期对：两个不同的已知时期，按时间窗顺序返回。
export function resolvePair(from, to) {
  if (!isPeriod(from) || !isPeriod(to) || from === to) return null;
  return periodDays[from] <= periodDays[to] ? [from, to] : [to, from];
}

export function catalog() {
  return {
    width: across, tileWidth, minimumCoverage, defaultPair,
    periods: periods.map(id => ({id, label: periodNames[id], day: periodDays[id]})),
    plots: Object.values(plots).map(({verifiedDetail, ...plot}) => plot),
  };
}
