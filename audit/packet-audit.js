import assert from 'node:assert/strict';

function networkRaster(result, name) {
  return result.stages.find(stage => stage.name === name).rasters;
}

export function checkIdentity(single, split) {
  for (const name of ['first_map', 'changed_period', 'first_detail', 'pair_detail']) {
    const one = networkRaster(single, name);
    const other = networkRaster(split, name);
    const payloads = values => values.map(item => ({path: item.path, body: item.body}))
      .toSorted((a, b) => a.path.localeCompare(b.path));
    assert.deepEqual(payloads(one), payloads(other), '两种构建使用的影像正文不一致');
  }
  const initial = networkRaster(split, 'first_map');
  const detailed = networkRaster(split, 'first_detail');
  const paired = networkRaster(split, 'pair_detail');
  const rawTile = 24 * 24 + 7;
  assert.ok(initial.every(packet => packet.body < rawTile), '粗尺度瓦片应使用紧凑的有损失为零编码');
  assert.ok(detailed.some(packet => packet.body === rawTile), '细看纹理应保留原始像素');
  // 选定两期的细看瓦片合计正文不超过 1400 字节，其他时期的数据不进入该节点。
  const pairBudget = 1400;
  assert.equal(paired.length, 2, '时期对细看节点只能请求两张瓦片');
  assert.ok(paired.every(packet => packet.body > 0), '细看瓦片正文须为正数');
  assert.ok(paired.reduce((sum, packet) => sum + packet.body, 0) <= pairBudget,
    '两图合计正文超出预算 ' + pairBudget + ' 字节');
}
