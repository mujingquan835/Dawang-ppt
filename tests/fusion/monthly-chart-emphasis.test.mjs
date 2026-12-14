import test from 'node:test';
import assert from 'node:assert/strict';
import { createTheme, multiLineChart } from '../../skills/dawang-ppt/project/src/fusion/authoring/layout-kit.mjs';

const values = [104, 92, 112, 106, 84, 115, 108, 111, 119, 114, 121, 126];
const palette = { primary: '#23338B', ink: '#111827', pop: '#FA6500', accent: '#23338B', surface: '#FFFFFF' };
function draw(emphasis, variant = 'line', actual = values) {
  const { elements } = multiLineChart({
    id: 'lc', x: 96, y: 176, width: 1728, height: 501, theme: createTheme({ palette }),
    unit: '%', categories: values.map((_, i) => (i + 1) + '月'), variant, emphasis,
    series: [{ name: '达成率', values: actual }, { name: '目标', values: values.map(() => 100), dashed: true }],
  });
  return Object.fromEntries(elements.map(e => [e.id.slice(3), e]));
}

for (const variant of ['line', 'area', 'bars']) {
  test(variant + ' 按缺口分主次，对照线有明确目标，末点不抢焦点', () => {
    const e = draw({ mode: 'shortfall' }, variant);
    assert.equal(e['target'].text, '100%');
    assert.equal(e['vl-1-5'].text, '84%');
    assert.ok(e['vl-1-5'].style.fontSize > e['vl-1-2'].style.fontSize);
    assert.ok(e['vl-1-2'].style.fontSize > e['vl-1-12'].style.fontSize);
    assert.ok(e['gap-5'] && e['gap-2'] && !e['gap-12']);
    assert.equal(e[variant === 'bars' ? 'cb-5' : 'dot-1-5'].style.fill, palette.pop);
  });
  test(variant + ' 自定义范围包含起止点', () => {
    const e = draw({ mode: 'range-end', from: '7月', to: '12月' }, variant);
    const [x,,w] = e.range.bounds;
    const center = i => e['cat-' + i].bounds[0] + e['cat-' + i].bounds[2] / 2;
    assert.ok(center(6) < x && x < center(7) && center(12) < x + w);
    assert.ok(e['vl-1-12'].style.fontSize > e['vl-1-5'].style.fontSize);
    assert.equal(e['vl-1-12'].text, '126%');
  });
}
test('根据实际输入重算缺口，无缺口不虚构重点，旧稿保留末点', () => {
  const e = draw({ mode: 'shortfall' }, 'line', values.with(4, 103).with(7, 78));
  assert.ok(e['gap-8'] && !e['gap-5']);
  assert.equal(e['vl-1-8'].text, '78%');
  assert.ok(!draw({ mode: 'shortfall' }, 'line', values.map(() => 101))['gap-1']);
  const old = draw();
  assert.equal(old['dot-1-12'].style.fill, palette.pop);
  assert.equal(old['vl-1-12'].text, '126');
  assert.ok(!old.range && !old.target);
});

test('区间末点可以不是最后一月，类别不匹配或缺数拒绝猜测', () => {
  const e = draw({ mode: 'range-end', from: '3月', to: '6月' });
  assert.ok(e['vl-1-6'].style.fontSize > e['vl-1-12'].style.fontSize);
  assert.throws(() => draw({ mode: 'range-end', from: '7月', to: '春季' }), /from、to/);
  assert.throws(() => draw({ mode: 'shortfall' }, 'line', values.slice(1)), /一一对应/);
});
