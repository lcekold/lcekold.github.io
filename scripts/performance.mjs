import assert from 'node:assert/strict';
import {mkdirSync, writeFileSync} from 'node:fs';
import {launch} from 'chrome-launcher';
import lighthouse from 'lighthouse';
import {browseUrl} from '../src/components/library/catalog.mjs';

const base = 'http://127.0.0.1:4321';
const output = 'reports/lighthouse';
mkdirSync(output, {recursive:true});
const routes = {
  home: '/', library: '/notes/', guide: browseUrl('工控/EtherCAT'),
  ordinary: '/notes/bootloader-app/', long: '/notes/ethercat-redundancy/',
};
const report = {};

/******************************************************************************
- brief     : 返回同一移动端场景三次冷启动的中位数。
- param     : [in] runs - 同一页面的三次测量
              [in] key - 性能或无障碍分数字段
- Return    : 从 0 到 100 的中位得分
- Note      : None
 ******************************************************************************/
function median(runs, key) {
  const [a, b, c] = runs;
  const values = [a[key], b[key], c[key]];
  return values.toSorted(compareScore)[1];
}

/******************************************************************************
- brief     : 按分数从低到高排序。
- param     : [in] a - 前一项分数
              [in] b - 后一项分数
- Return    : 负数表示前者较小，正数表示后者较小，零表示相同
- Note      : None
 ******************************************************************************/
function compareScore(a, b) {
  return a - b;
}

/******************************************************************************
- brief     : 用独立的临时 Chrome 配置对生产页面执行移动端 Lighthouse。
- param     : [in] path - 本机生产预览的相对路径
              [in] name - 场景代号
              [in] round - 本页测量序号，从 1 起
- Return    : 本次的访问地址、分数、传输量和关键绘制指标
- Note      : 浏览器退出时释放临时配置。无论结果是否达标都保存本地原始报告。
 ******************************************************************************/
async function audit(path, name, round) {
  const browser = await launch({chromeFlags: [
    '--headless=new', '--no-first-run', '--disable-extensions', '--disable-background-networking',
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
  ]});
  try {
    const result = await lighthouse(base + path, {
      port: browser.port, onlyCategories: ['performance', 'accessibility'], logLevel: 'error', output: 'json',
    });
    if (!result) throw new Error('Lighthouse 未返回数据 ' + name);
    const {lhr} = result;
    writeFileSync(output + '/' + name + '-' + round + '.json', result.report);
    if (lhr.runtimeError) throw new Error('浏览器未能加载页面 ' + name);
    assert.equal(lhr.finalDisplayedUrl ?? lhr.finalUrl, base + path);
    return {
      url: base + path, version: lhr.lighthouseVersion, userAgent: lhr.userAgent,
      preset: lhr.configSettings.formFactor, throttling: lhr.configSettings.throttling,
      performance: Math.round(lhr.categories.performance.score * 100),
      accessibility: Math.round(lhr.categories.accessibility.score * 100),
      bytes: lhr.audits['total-byte-weight'].numericValue,
      lcpMs: Math.round(lhr.audits['largest-contentful-paint'].numericValue),
      cls: lhr.audits['cumulative-layout-shift'].numericValue,
    };
  } finally {
    await browser.kill();
  }
}

for (const [name, path] of Object.entries(routes)) {
  const runs = [];
  for (let round = 1; round <= 3; round++) {
    const result = await audit(path, name, round);
    runs.push(result);
    console.log(name, round, result.performance, result.accessibility);
  }
  const performance = median(runs, 'performance');
  const accessibility = median(runs, 'accessibility');
  report[name] = {performance, accessibility, runs};
  writeFileSync(output + '/scores.json', JSON.stringify(report, null, 2) + '\n');
  if (performance < 90 || accessibility < 95) process.exitCode = 1;
}
