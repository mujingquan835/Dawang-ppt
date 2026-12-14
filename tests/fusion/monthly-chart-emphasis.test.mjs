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

test('动态规则处理并列、严格连续增长、无超额与关闭重点',()=>{
  const pick=(mode,actual)=>Object.keys(draw({mode},'line',actual)).filter(k=>k.startsWith('band-'));
  assert.deepEqual(pick('max',values.with(0,126)),['band-1','band-12']);
  assert.deepEqual(pick('min',values),['band-5']);
  assert.deepEqual(pick('excess',values),['band-12']);
  assert.deepEqual(pick('excess',values.map(()=>100)),[]);
  assert.deepEqual(pick('off',values),[]);
  assert.ok(!draw({mode:'growth'},'line',values.map(()=>102)).range);
  const growth=draw({mode:'growth'},'line',[1,2,3,1,1,2,3,2,2,5,6,4]);
  assert.ok(growth.range);
  assert.equal(growth['vl-1-11'].style.fontSize,30);
  assert.throws(()=>draw({mode:'manual',category:'春季'}),/不存在/);
});

test('图例、网格、轴、目标线和标签可独立隐藏，底色和重点色可覆盖',()=>{
  const {elements}=multiLineChart({id:'lc',x:96,y:176,width:1728,height:501,theme:createTheme({palette}),
    unit:'%',categories:values.map(String),emphasis:{mode:'min'},series:[{values},{values:values.map(()=>100),dashed:true}],
    view:{labels:false,axis:false,grid:false,target:false,legend:false,highlight:'#008866',band:'#e1ffee',background:'#fafafa'}});
  const get=id=>elements.find(e=>e.id==='lc-'+id);
  assert.equal(get('panel').style.fill,'#fafafa');
  assert.equal(get('dot-1-5').style.fill,'#008866');
  assert.equal(get('band-5').style.fill,'#e1ffee');
  assert.ok(!elements.some(e=>/^lc-(?:lg|vl|cat|tick|target|gap)/.test(e.id)));
});
