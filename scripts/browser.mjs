import assert from 'node:assert/strict';
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {chromium} from 'playwright-core';
import AxeBuilder from '@axe-core/playwright';
import {browseUrl, topicRedirects} from '../src/components/library/catalog.mjs';

const baseURL = 'http://127.0.0.1:4321';
const directory = 'reports/screenshots';
const report = {widths: [], search: {}, errors: [], accessibility: {}, transfers: {}, checks: []};
const notes = JSON.parse(readFileSync('.cache/notes.json', 'utf8'));
const gallery = JSON.parse(readFileSync('.cache/gallery.json', 'utf8'));
const routes = new Map();
for (const note of notes) routes.set(note.filename, note);
const ether = '/notes/ethercat-redundancy/';
const mutex = '/notes/freertos-mutex/';
const queries = ['线缆冗余', 'ethercat', 'xSemaphoreTake'];
const samples = {
  home: '/', notes: '/notes/', search: '/search/?q=' + encodeURIComponent(queries[0]),
  article: ether, code: mutex, about: '/about/', ethercat: browseUrl('工控/EtherCAT'),
  freertos: browseUrl('嵌入式与硬件/FreeRTOS'), filter: '/notes/?filter=FreeRTOS+%E9%98%9F%E5%88%97',
  resume: '/about/print/', ordinary: '/notes/bootloader-app/',
};
mkdirSync(directory, {recursive: true});

/******************************************************************************
- brief     : 检查视口和实际正文宽度，用于检测整页横向溢出。
- param     : None
- Return    : 以 CSS 像素为单位的页面和视口宽度
- Note      : None
 ******************************************************************************/
function dimensions() {
  return {width: document.documentElement.scrollWidth, viewport: document.documentElement.clientWidth};
}

/******************************************************************************
- brief     : 将错误位置写入测试报告，持续检查其他页面。
- param     : [in] condition - 是否符合预期
              [in] description - 本次核对的场景名称
- Return    : None
- Note      : None
 ******************************************************************************/
function check(condition, description) {
  if (condition) report.checks.push(description);
  else report.errors.push(description);
}

/******************************************************************************
- brief     : 以当前浏览器环境测试桌面和窄屏，保存关键页面实图。
- param     : [in] page - 独立的测试页面
              [in] width - CSS 像素
              [in] theme - 浅色或深色
              [in] capture - 是否需要截图
              [in] height - 可选的 CSS 视口高度
- Return    : 所有页面检查完成后结束
- Note      : 仅打开本机生成的页面。超长文章只截取首屏，避免输出大尺寸空白图。
 ******************************************************************************/
async function layout(page, width, theme, capture, height = width <= 390 ? 844 : 960) {
  await page.setViewportSize({width, height});
  await page.emulateMedia({colorScheme: theme, reducedMotion: 'reduce'});
  for (const [name, path] of Object.entries(samples)) {
    const response = await page.goto(path, {waitUntil: 'load'});
    assert.equal(response.status(), 200, name);
    if (name === 'search') await page.locator('#search-results .note-row').first().waitFor();
    if (name === 'filter') await page.locator('#filter-results .note-row').first().waitFor();
    await page.locator('h1').first().waitFor();
    const shape = await page.evaluate(dimensions);
    const label = name + '-' + width + '-' + theme;
    check(shape.width <= shape.viewport + 1, '页面宽度 ' + label + ' ' + shape.width + '/' + shape.viewport);
    if (capture) {
      const fullPage = ['home', 'about', 'resume', 'notes', 'ethercat', 'freertos'].includes(name);
      await page.screenshot({path: directory + '/' + label + '.jpg', type: 'jpeg', quality: 90, fullPage});
    }
    if (capture && width === 390 && ['home','article','about','notes','search','code','filter','ethercat','freertos'].includes(name)) {
      const audit = await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa','wcag22aa']).analyze();
      const violations = [];
      for (const rule of audit.violations) {
        const nodes = [];
        for (const node of rule.nodes.slice(0, 4)) nodes.push({target: node.target, reason: node.failureSummary});
        violations.push({id: rule.id, impact: rule.impact, count: rule.nodes.length, nodes});
      }
      report.accessibility[label] = violations;
      if (violations.length) report.errors.push('无障碍问题 ' + label + ' ' + violations.length);
    }
  }
  report.widths.push({width, theme});
  console.log('布局检查', width, theme);
}

/******************************************************************************
- brief     : 计算页面初次呈现后的传输量，包含主文档、样式和实际加载的图片。
- param     : None
- Return    : 本次导航和加载资源的字节合计及路径列表
- Note      : 同源页面测量使用 PerformanceResourceTiming，不读取浏览器个人资料。
 ******************************************************************************/
function transfers() {
  const entries = [...performance.getEntriesByType('navigation'), ...performance.getEntriesByType('resource')];
  let bytes = 0;
  const paths = [];
  for (const entry of entries) {
    bytes += entry.transferSize;
    paths.push(new URL(entry.name).pathname);
  }
  return {bytes, paths};
}

/******************************************************************************
- brief     : 在独立的冷缓存浏览环境中检查代表页加载后两秒的网络资源。
- param     : [in] browser - 无用户配置的测试浏览器
- Return    : 全部代表页记录完成后结束
- Note      : None
 ******************************************************************************/
async function network(browser) {
  for (const name of ['home','notes','ethercat','ordinary','article']) {
    const context = await browser.newContext({baseURL, viewport: {width: 390, height: 844}});
    const page = await context.newPage();
    await page.goto(samples[name], {waitUntil:'load'});
    await page.waitForTimeout(2000);
    const data = await page.evaluate(transfers);
    report.transfers[name] = data;
    check(!data.paths.join(' ').includes('/pagefind/'), name + ' 未预载搜索程序');
    check(!data.paths.includes('/library.json'), name + ' 未预载标题筛选索引');
    if (name === 'home') {
      check(data.bytes > 0 && data.bytes <= 500 * 1024, '首页首屏不超过 500 KiB');
      check(gallery.length === 3, '接线图清单包含三张原图');
      for (const image of gallery) {
        check(!data.paths.includes(image.original), '首页没有预取接线原图 ' + image.original);
      }
      check(!data.paths.includes('/legacy.json'), '没有旧书签时不读取迁移表');
    }
    await context.close();
  }
}

/******************************************************************************
- brief     : 核对浏览器归还焦点的目标，避免键盘用户失去当前位置。
- param     : [in] el - 应获得焦点的元素
- Return    : 元素为当前焦点时返回 true，否则返回 false
- Note      : None
 ******************************************************************************/
function focused(el) {
  return document.activeElement === el;
}

/******************************************************************************
- brief     : 验证首页主题、图片切换、大图键盘操作和搜索快捷键。
- param     : [in] page - 本机测试页面
- Return    : 所有交互断言完成后结束
- Note      : None
 ******************************************************************************/
async function home(page) {
  await page.goto('/');
  await page.keyboard.press('Tab');
  check(await page.locator('.skip').evaluate(focused), 'Tab 首次定位到跳至正文');
  await page.locator('.theme').click();
  const theme = await page.locator('html').getAttribute('data-theme');
  await page.reload();
  check(theme === 'dark' && await page.locator('html').getAttribute('data-theme') === theme, '手动深色主题刷新后保留');
  await page.locator('.theme').click();
  await page.getByRole('link', {name:'查看单点断线'}).click();
  check((await page.locator('#figure-summary').textContent()).includes('断点'), '图文切换到断线位置');
  await page.locator('.enlarge').focus();
  await page.keyboard.press('Enter');
  await page.locator('.feature-viewer[open]').waitFor();
  await page.keyboard.press('ArrowRight');
  check((await page.locator('#viewer-title').textContent()).trim() === '冗余接线', '键盘切换到下一张原图');
  await page.keyboard.press('Escape');
  check(await page.locator('.enlarge').evaluate(focused), '关闭大图归还焦点');
  await page.keyboard.press('Control+k');
  await page.waitForURL(baseURL + '/search/');
  await page.locator('#search-input').waitFor();
  check(await page.locator('#search-input').evaluate(focused), 'Ctrl K 聚焦搜索输入框');
}

/******************************************************************************
- brief     : 等待页面显示本次输入对应的 Pagefind 结果。
- param     : [in] query - 本轮输入文本
- Return    : 显示正确查询和结果时返回 true，仍在检索时返回 false
- Note      : None
 ******************************************************************************/
function searchComplete(query) {
  return new URL(location.href).searchParams.get('q') === query &&
    document.querySelector('#search-results .note-row') && document.getElementById('search-status').textContent.includes('找到 ');
}

/******************************************************************************
- brief     : 按用户输入的实际流程计时，直至查询和结果同时显示。
- param     : [in] page - 搜索页面
              [in] query - 关键词
- Return    : 从输入至结果可见的毫秒数
- Note      : None
 ******************************************************************************/
async function queryTime(page, query) {
  const start = performance.now();
  await page.fill('#search-input', query);
  await page.waitForFunction(searchComplete, query, {timeout: 12000});
  return Math.round(performance.now() - start);
}

/******************************************************************************
- brief     : 将热查询的延迟样本按数值从小到大排列。
- param     : [in] a - 第一个样本，单位毫秒
              [in] b - 第二个样本，单位毫秒
- Return    : 负值为前者小，正值为后者小，零为相等
- Note      : None
 ******************************************************************************/
function compareNumbers(a, b) {
  return a - b;
}

/******************************************************************************
- brief     : 在首次查询中按浏览器请求记录主线程和工作线程收到的索引文件大小。
- param     : [in] request - 刚结束的一条本机请求
- Return    : 按响应体和响应头分别计数的字节记录
- Note      : None
 ******************************************************************************/
async function indexTransfer(request) {
  const sizes = await request.sizes();
  return {path: new URL(request.url()).pathname, body: sizes.responseBodySize, headers: sizes.responseHeadersSize};
}

/******************************************************************************
- brief     : 返回当前页面纵向位置，用以比较离开前与返回后的阅读位置。
- param     : None
- Return    : 距离顶部的 CSS 像素数
- Note      : None
 ******************************************************************************/
function currentY() {
  return window.scrollY;
}

/******************************************************************************
- brief     : 把目标放到视口中心，避免固定头部遮盖选中的条目。
- param     : [in] element - 将要打开的目录条目或公式
- Return    : None
- Note      : None
 ******************************************************************************/
function centerItem(element) {
  element.scrollIntoView({block: 'center', behavior:'instant'});
}

/******************************************************************************
- brief     : 等待公式所用本地字体就绪，并核实浏览器确实加载了 KaTeX 字体。
- param     : None
- Return    : 匹配到至少一款已加载的 KaTeX 字体时返回 true
- Note      : None
 ******************************************************************************/
async function mathReady() {
  await document.fonts.ready;
  for (const face of document.fonts) {
    if (face.family.includes('KaTeX') && face.status === 'loaded') return true;
  }
  return false;
}

/******************************************************************************
- brief     : 核对手机切换目录、分页链接、独立刷新和返回定位。
- param     : [in] page - 浏览器中的手机页面
- Return    : 检查结束时完成
- Note      : 读取现有工控目录，所有导航均经真实的页面入口。
 ******************************************************************************/
async function directoryReading(page) {
  await page.goto('/notes/');
  await page.locator('label[for="picker"]').click();
  await page.locator('#library-dirs a').filter({hasText:'工控'}).first().click();
  await page.locator('#note-list .pagination a[rel="next"]').click();
  const listing = page.url();
  await page.reload();
  check(await page.locator('#note-list .pagination a[rel="prev"]').isVisible(), '指定目录分页可刷新');
  const item = page.locator('#note-list .note-row').last();
  await item.evaluate(centerItem);
  const position = await page.evaluate(currentY);
  await item.click();
  await page.locator('.reader-return').first().click();
  await page.waitForURL(listing);
  await page.locator('#note-list .note-row').last().waitFor();
  check(position > 0 && Math.abs(await page.evaluate(currentY) - position) < 8, '从正文返回恢复目录、页码和滚动位置');
  check(await item.evaluate(focused), '从普通笔记返回后可以继续按 Tab 浏览列表');
}


/******************************************************************************
- brief     : 验证目录跳页、查找、键盘退出和真实导读入口
- param     : [in] page - 处于手机尺寸的独立标签页
- Return    : 完成全部目录与小节断言后结束
- Note      : 使用当前公开笔记数量推算末页，不依赖固定文章总数。
 ******************************************************************************/
async function libraryReading(page) {
  await page.goto('/notes/');
  const last = Math.ceil(notes.length / 12);
  const field = page.locator('#note-filter');
  check(await page.locator('a[href^="/topics/"]').count() === 0, '笔记库不再使用专题链接');
  check((await page.locator('.main-nav [aria-current]').textContent()).trim() === '笔记库', '导航选中笔记库');
  const destination = await page.locator('#note-list .row-folder').first().getAttribute('href');
  await page.locator('#note-list .row-folder').first().click();
  await page.waitForURL(baseURL + destination);
  check(await page.locator('.crumbs strong').isVisible(), '点击蓝色目录名直接浏览同目录笔记');
  await page.goBack();
  await page.locator('#page-jump').selectOption(String(last));
  await page.waitForURL(baseURL + browseUrl('', last));
  check(await page.locator('#note-list .note-row').count() === notes.length - 12 * (last - 1), '手机页首可直接跳到全部笔记末页');
  check(await page.locator('[data-guide]').count() === 0, '翻页后省略导读');
  await page.locator('#footer-jump').selectOption('1');
  await page.waitForURL(baseURL + '/notes/');
  await page.locator('label[for="picker"]').click();
  await page.locator('#dir-toggle').click();
  const folder = page.locator('#dir-input');
  check(await folder.evaluate(focused), '打开目录查找时聚焦输入框');
  await folder.fill('FreeRTOS');
  check(await page.locator('#dir-tree a[href="' + samples.freertos + '"]').isVisible(), '按目录名查找会展开父目录');
  await page.locator('a[data-path="嵌入式与硬件/FreeRTOS"] + details > summary').click();
  check(await page.locator('a[data-path="嵌入式与硬件/FreeRTOS/基本语法"]').isVisible(),
    '查到父目录后仍可继续展开其完整子目录');
  await folder.fill('不存在的目录-0364');
  check(await page.locator('#dir-empty').isVisible(), '找不到目录时显示提示');
  await folder.press('Escape');
  check(await page.locator('#dir-toggle').evaluate(focused), '退出查找后焦点回到目录按钮');
  await page.keyboard.press('Escape');
  check(await page.locator('#picker').evaluate(focused) && !await page.locator('#library-dirs').isVisible(), '再次按 Esc 收起手机目录');
  await page.locator('[data-route][href="' + samples.ethercat + '"]').click();
  await page.waitForURL(baseURL + samples.ethercat);
  check(await page.locator('[data-guide] .path').count() === 4, 'EtherCAT 提供四条有序学习路线');
  check(await page.locator('[data-question]').count() === 3, 'EtherCAT 提供三个真实小节入口');
  const toggler = page.locator('[data-block="routes"] summary');
  await toggler.focus();
  await page.keyboard.press('Enter');
  await page.reload();
  check(!await page.locator('[data-step]').first().isVisible(), '重新打开时记住导读的折叠选择');
  await toggler.click();
  const questions = page.locator('[data-block="questions"] summary');
  if (!await page.locator('[data-question]').first().isVisible()) await questions.click();
  const question = page.locator('[data-question]').nth(2);
  const url = await question.getAttribute('href');
  await question.click();
  await page.waitForURL(baseURL + url);
  const target = decodeURIComponent(url.split('#')[1]);
  await page.waitForFunction(landedOnSection, target);
  check(await page.evaluate(landedOnSection, target), '问题链接定位到冗余接线原文小节且不被目录遮挡');
  await page.locator('.reader-return').first().click();
  await page.waitForURL(baseURL + samples.ethercat);
  check(await question.isVisible(), '从工程问题返回后保留展开状态');
  check(await question.evaluate(focused), '从工程问题返回后焦点仍在刚才的问题上');
  await field.fill('FreeRTOS');
  await page.locator('#filter-empty').waitFor();
  check(await page.locator('#filter-results .note-row').count() === 0, 'EtherCAT 范围不会匹配其他方向的笔记');
  await page.locator('#widen-search').click();
  await page.waitForURL(baseURL + '/notes/?filter=FreeRTOS');
  await page.locator('#filter-results .note-row').first().waitFor();
  check(await field.inputValue() === 'FreeRTOS', '扩大到全部目录时保留筛选词');
  await page.locator('#filter-jump').selectOption('2');
  await page.waitForURL(baseURL + '/notes/?filter=FreeRTOS&p=2');
  await page.reload();
  const hit = page.locator('#filter-results .note-row').last();
  await hit.waitFor();
  const from = page.url();
  await hit.evaluate(centerItem);
  const y = await page.evaluate(currentY);
  await hit.click();
  await page.locator('.reader-return').first().click();
  await page.waitForURL(from);
  await hit.waitFor();
  check(await field.inputValue() === 'FreeRTOS' && await page.locator('#filter-jump').inputValue() === '2',
    '从笔记返回筛选结果时恢复关键词和页码');
  check(y > 0 && Math.abs(await page.evaluate(currentY) - y) < 8, '恢复筛选结果的浏览位置');
  check(await hit.evaluate(focused), '从筛选的第二页读完笔记后恢复阅读入口焦点');
  await field.fill('EtherCAT WKC');
  const answer = page.locator('#matched-questions .answer').first();
  await answer.waitFor();
  await field.press('ArrowDown');
  check(await answer.evaluate(focused) && (await answer.getAttribute('href')).includes('#section-'),
    '标题不含 WKC 时也能搜到精确的工程问题小节');
  await answer.press('Enter');
  await page.locator('.reader-content :target').waitFor();
  check((await page.locator('.reader-content :target').textContent()).includes('WKC'), '工程问题结果打开实际 WKC 小节');
  await page.locator('.reader-return').first().click();
  await answer.waitFor();
  check(await answer.evaluate(focused), '返回后焦点回到键盘打开的 WKC 答案');
  await field.fill('FreeRTOS 队列');
  await page.waitForURL(baseURL + '/notes/?filter=FreeRTOS+%E9%98%9F%E5%88%97');
  check(await page.locator('#filter-results a[href="/notes/freertos-queue/"]').count() === 1, '筛选可以组合目录名和标题');
  const folderUrl = new URL(await page.locator('#filter-results .row-folder:visible').first().getAttribute('href'), baseURL);
  check(folderUrl.pathname.startsWith('/notes/browse/') && folderUrl.searchParams.get('filter') === 'FreeRTOS 队列',
    '筛选结果中的目录链接带上原关键词');
  await field.press('ArrowDown');
  check(await page.locator('#filter-results .note-row').first().evaluate(focused), '按下方向键可以进入首个匹配结果');
  await field.fill('MQTT发布#');
  await page.locator('#filter-results a[href="/notes/mqtt-publish-subscribe/"]').waitFor();
  check(new URL(page.url()).searchParams.get('filter') === 'MQTT发布#', '筛选支持特殊字符原文件名');
  await field.press('Escape');
  check(await field.inputValue() === '' && !new URL(page.url()).search && await page.locator('#browse-view').isVisible(),
    '清空筛选后回到原始列表');
  await field.fill('C++');
  await page.locator('#filter-results .note-row').first().waitFor();
  await page.locator('.full-search').click();
  await page.locator('#search-results a').first().waitFor();
  check(new URL(page.url()).searchParams.get('q') === 'C++', '从标题筛选转为全文搜索时加号不丢失');
}

/******************************************************************************
- brief     : 检查标题索引首次加载失败后能在当前目录恢复
- param     : [in] page - 浏览器独立标签页
- Return    : 重试与清空判断完成后结束
- Note      : None
 ******************************************************************************/
async function filterRecovery(page) {
  await page.route('**/library.json*', blockIndex);
  await page.goto(samples.freertos);
  await page.locator('#note-filter').fill('队列');
  await page.locator('#filter-error').waitFor();
  await page.unroute('**/library.json*', blockIndex);
  await page.locator('#filter-retry').click();
  await page.locator('#filter-results .note-row').first().waitFor();
  check(await page.locator('#filter-results a[href="/notes/freertos-queue/"]').count() === 1, '标题索引重新加载后恢复当前目录结果');
  await page.locator('#filter-clear').click();
  check(page.url() === baseURL + samples.freertos, '重试后清空查询不离开原有目录');
}

/******************************************************************************
- brief     : 验证冷启动、热搜索、书签查询、代码检索与读后返回。
- param     : [in] page - 经过快捷键进入的搜索页面
- Return    : 全部测量完成后结束
- Note      : 交替输入三类检索词，防止同一查询直接复用旧的 DOM 结果。
 ******************************************************************************/
async function search(page) {
  const pending = [];
/******************************************************************************
- brief     : 收集独立索引响应，避免仅统计主文档的资源时间线。
- param     : [in] request - 本轮首次查询完成的网络请求
- Return    : None
- Note      : None
 ******************************************************************************/
  function trackIndex(request) {
    if (new URL(request.url()).pathname.startsWith('/pagefind/')) pending.push(indexTransfer(request));
  }
  page.context().on('requestfinished', trackIndex);
  const cold = await queryTime(page, queries[0]);
  await page.waitForTimeout(120);
  page.context().off('requestfinished', trackIndex);
  const files = await Promise.all(pending);
  let bytes = 0;
  for (const file of files) bytes += file.body + file.headers;
  report.search.first = {ms: cold, bytes, files};
  check(bytes > 0 && files.length > 2, '首次检索独立统计索引响应');
  for (const query of queries) {
    await page.goto('/search/?q=' + encodeURIComponent(query));
    await page.waitForFunction(searchComplete, query);
    const match = query === 'xSemaphoreTake' ? mutex : ether;
    check(await page.locator('#search-results a[href$="' + match + '"]').count() === 1, '检索命中代表笔记 ' + query);
    report.search[query] = {runs:[]};
  }
  for (let round = 0; round < 5; round++) {
    for (const q of queries) report.search[q].runs.push(await queryTime(page, q));
  }
  for (const q of queries) {
    const row = report.search[q];
    row.median = row.runs.toSorted(compareNumbers)[2];
    check(row.median <= 200, '热搜索中位数 ' + q + ' ' + row.median + ' ms');
  }
  const field = page.locator('#search-input');
  const hits = page.locator('#search-results .note-row');
  check(await hits.first().locator('[data-title]').textContent() === '06-FreeRtos互斥量（优先级继承）例程',
    '按函数名查找时搜索结果保留笔记编号');
  await field.focus();
  await field.dispatchEvent('compositionstart');
  await page.keyboard.press('ArrowDown');
  check(await field.evaluate(focused), '输入法选词时下键保留输入焦点');
  await field.dispatchEvent('compositionend');
  await field.press('Enter');
  await page.waitForFunction(searchComplete, 'xSemaphoreTake');
  await page.keyboard.press('ArrowDown');
  check(await hits.first().evaluate(focused), '从搜索框直接选择首条结果');
  await page.keyboard.press('ArrowDown');
  check(await hits.nth(1).evaluate(focused), '下键选择下一篇笔记');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  check(await field.evaluate(focused), '从首条结果上移回到搜索框');
  await page.keyboard.press('Tab');
  check(await page.locator('#search-clear').evaluate(focused), '搜索快捷键不改变原生 Tab 顺序');
  await field.press('ArrowDown');
  await page.keyboard.press('Enter');
  await page.waitForURL(baseURL + mutex);
  await page.locator('.reader-return').first().click();
  await page.waitForFunction(searchComplete, 'xSemaphoreTake');
  check(await page.inputValue('#search-input') === 'xSemaphoreTake', '读后返回保留检索条件');
  await queryTime(page, 'ethercat');
  const later = page.locator('#search-results .note-row').last();
  await later.evaluate(centerItem);
  const position = await page.evaluate(currentY);
  await later.click();
  await page.locator('.reader-return').first().click();
  await page.waitForFunction(searchComplete, 'ethercat');
  check(position > 0 && Math.abs(await page.evaluate(currentY) - position) < 8, '返回搜索页恢复结果滚动位置');
  await queryTime(page, 'Bootloader+APP');
  check(await page.locator('a[href$="/notes/bootloader-app/"]:visible').count() > 0, '查询中的加号不丢失');
  await queryTime(page, 'MQTT发布#');
  check(await page.locator('a[href$="/notes/mqtt-publish-subscribe/"]:visible').count() > 0, '带井号的 MQTT 文件名能找到原文');
  await queryTime(page, 'EtherCAT冗余很详细版');
  check(await hits.first().getAttribute('href') === baseURL + ether, '按文件名检索可以定位精选笔记');
  check(await hits.first().locator('[data-title]').textContent() === 'EtherCAT冗余很详细版', '搜索结果沿用精选笔记文件名');
  await queryTime(page, 'C++');
  const languages = JSON.parse(readFileSync('dist/pagefind/pagefind-entry.json','utf8'));
  check(languages.include_characters.includes('+') && languages.include_characters.includes('#'), '技术名称中的加号和井号独立参与索引');
  await page.fill('#search-input', 'unmatchedword000493zzzz');
  await page.locator('#search-empty').waitFor();
  await page.keyboard.press('ArrowDown');
  check(await field.evaluate(focused), '没有结果时下键保持输入焦点');
  await page.locator('#search-clear').click();
  await page.locator('#suggested-notes').waitFor();
  check((await page.inputValue('#search-input')) === '', '清空无结果的关键词');
}

/******************************************************************************
- brief     : 记录测试上下文的复制内容，避免改变作者剪贴板。
- param     : None
- Return    : None
- Note      : 只在单独创建的临时测试上下文里模拟剪贴板。
 ******************************************************************************/
function isolatedClipboard() {
  Object.defineProperty(navigator, 'clipboard', {value: {
    /******************************************************************************
- brief     : 模拟成功写入并记录精确文本。
- param     : [in] text - 提交给剪贴板的整段代码
- Return    : 成功状态
- Note      : None
 ******************************************************************************/
    async writeText(text) { window.copiedText = text; },
  }});
}

/******************************************************************************
- brief     : 读取测试替身接收的文本以核对缩进和换行。
- param     : None
- Return    : 测试上下文内的复制结果
- Note      : None
 ******************************************************************************/
function readCopy() {
  return window.copiedText;
}

/******************************************************************************
- brief     : 确认页面原生代码块换行策略。
- param     : [in] el - 当前代码块
- Return    : 计算所得的 white-space 值
- Note      : None
 ******************************************************************************/
function wrapMode(el) {
  return getComputedStyle(el).whiteSpace;
}

/******************************************************************************
- brief     : 确认浏览器已完成原生锚点定位，并核对顶部导航和折叠目录的遮挡范围。
- param     : [in] id - 经旧书签映射后的小节标识
- Return    : 小节在阅读区上半部分时返回 true
- Note      : 依赖实际页面位置，不用固定休眠时间代替定位校验。
 ******************************************************************************/
function landedOnSection(id) {
  const target = document.getElementById(id);
  if (!target) return false;
  const top = target.getBoundingClientRect().top;
  const header = document.querySelector('header.site-header').getBoundingClientRect().bottom;
  const toc = document.querySelector('.reader-toc summary').getBoundingClientRect().bottom;
  return top >= Math.max(header, toc) - 1 && top <= innerHeight / 2;
}

/******************************************************************************
- brief     : 从两个历史片段和不同字符的文件名逐一测试真实浏览器跳转。
- param     : [in] page - 隔离的测试页面
- Return    : 完成合法与非法书签检查后结束
- Note      : None
 ******************************************************************************/
async function bookmarks(page) {
  const entry = routes.get('EtherCAT冗余很详细版');
  for (const [prefix, id] of [['/', '1.1.1 线缆冗余的作用'], ['/index.html', 'h3-1-1-1-']]) {
    await page.goto(prefix + '?tid=' + encodeURIComponent(entry.source) + '#' + encodeURIComponent(id));
    const target = 'section-1-1-1-线缆冗余的作用';
    await page.waitForURL(baseURL + ether + '#' + encodeURIComponent(target), {timeout: 12000});
    await page.waitForFunction(landedOnSection, target, {timeout: 4000});
    check(await page.evaluate(landedOnSection, target), '打开旧书签定位并避开固定栏 ' + id);
    await page.reload();
    await page.waitForFunction(landedOnSection, target, {timeout: 4000});
    check(await page.evaluate(landedOnSection, target), '刷新后定位旧小节 ' + id);
  }
  const cases = [['blog/ABOUT/About Me.md','/about/']];
  for (const file of ['Bootloader+APP固件升级原理','02-MQTT发布#订阅模式介绍','01-ESP8266引脚定义&接线说明']) {
    const record = routes.get(file);
    if (record) cases.push([record.source,record.url]);
  }
  for (const [source, url] of cases) {
    await page.goto('/?tid=' + encodeURIComponent(source));
    await page.waitForURL(baseURL + url);
    check(await page.locator('h1').isVisible(), '旧文件地址 ' + url);
  }
  for (const invalid of ['%ZZ', 'https%3A%2F%2Fexample.invalid', 'blog%2F..%2Fconfig.json', 'blog%252FABOUT%252FAbout%2520Me.md']) {
    await page.goto('/?tid=' + invalid);
    await page.locator('#bookmark-message').waitFor();
    check(page.url().startsWith(baseURL + '/?tid='), '错误书签不跳出站点');
  }
}

/******************************************************************************
- brief     : 检验文章交互、公式字体、路径编码和单页打印。
- param     : [in] page - 移动端测试页
- Return    : 完成断言和打印证据保存后结束
- Note      : None
 ******************************************************************************/
async function reader(page) {
  await page.goto(mutex);
  const block = page.locator('.code-block').first();
  check(await page.locator('.reader-toc [aria-current]').count() === 0, '阅读前言时目录不误标文末章节');
  check(await block.locator('pre').evaluate(wrapMode) === 'pre-wrap', '手机默认代码折行');
  await block.locator('.toggle-wrap').click();
  check(await block.locator('pre').evaluate(wrapMode) === 'pre', '原始代码行宽');
  await block.locator('.copy-code').click();
  const copied = await page.evaluate(readCopy);
  check(copied === await block.locator('code').textContent() && copied.includes('xSemaphoreTake'), '按原缩进完整复制 C 代码');
  await page.goto(ether);
  await page.locator('.wire-switch').click();
  check(await page.locator('.wire-switch').getAttribute('aria-checked') === 'true', '断线模拟');
  await page.locator('.wire-zoom').click();
  await page.locator('dialog[open]').waitFor();
  await page.keyboard.press('Escape');
  await page.locator('.wire-original').click();
  const preview = page.locator('.image-viewer[open] .viewer-source');
  check(await preview.getAttribute('href') === baseURL + gallery[1].original, '模拟断线后直接对照断点原图');
  await page.keyboard.press('ArrowRight');
  check(await preview.getAttribute('href') === baseURL + gallery[2].original, '键盘切换冗余接线原图');
  await page.locator('.viewer-prev').click();
  check(await preview.getAttribute('href') === baseURL + gallery[1].original, '按钮返回上一张原图');
  await page.keyboard.press('Escape');
  check(await page.locator('.wire-original').evaluate(focused), '图片对照关闭后焦点归还触发按钮');
  await page.locator('.reader-toc summary').click();
  check(await page.locator('.reader-toc nav').isVisible(), '移动目录可展开');
  await page.locator('.reader-toc summary').click();
  check(await page.locator('.reader-content .diagram img').count() === 4, '四个图表转为静态图');
  const photoNote = routes.get('初识Profinet') ?? routes.get('EtherCAT冗余很详细版');
  await page.goto(photoNote.url);
  const photo = page.locator('.reader-photo').first();
  await photo.click();
  await page.locator('.image-viewer[open] img').waitFor();
  await page.locator('.viewer-zoom').click();
  check(await page.locator('.viewer-stage.is-zoomed').isVisible(), '本地图片可放大');
  await page.keyboard.press('Escape');
  check(await photo.evaluate(focused), '原图弹窗退出后归还焦点');
  await page.goto(routes.get('02-四元数').url);
  await page.locator('.katex').first().waitFor();
  check(await page.locator('.katex-error').count() === 0, '四元数公式排版');
  const formula = page.locator('.katex').first();
  await formula.evaluate(centerItem);
  check(await page.evaluate(mathReady), '公式字体从本机完整载入');
  const shape = await page.evaluate(dimensions);
  check(shape.width <= shape.viewport + 1, '长公式只在行内滚动');
  await page.screenshot({path: directory + '/formula.jpg', quality:90});
  for (const [source, target] of [['Ethercat如何去使用','Ethercat概述'], ['00-全书导读','第2章 EtherCAT协议']]) {
    const note = routes.get(source);
    const to = routes.get(target).url;
    await page.goto(note.url);
    await page.locator('.reader-content a[href^="' + to + '"]').first().click();
    check(page.url().startsWith(baseURL + to), '相对文章链接 ' + target);
  }
  await page.goto('/about/print/');
  const pdf = await page.pdf({path:'reports/resume.pdf', format:'A4', preferCSSPageSize:true, printBackground:true});
  const sheets = pdf.toString('latin1').match(/\/Type\s*\/Page\b/gu) ?? [];
  check(sheets.length === 1, '打印简历为一页 A4');
  const links = pdf.toString('latin1');
  check(links.includes('https://lcekold.github.io/notes/') && !links.includes('http://127.0.0.1:4321/notes/'), '打印简历中保留公开网址');
}

/******************************************************************************
- brief     : 在关闭 JavaScript 的独立上下文里确认文章与目录仍可直接读取。
- param     : [in] browser - 测试专用浏览器
- Return    : 检查完成后关闭隔离上下文
- Note      : None
 ******************************************************************************/
async function staticReading(browser) {
  const context = await browser.newContext({baseURL, javaScriptEnabled:false, viewport:{width:390,height:844}});
  const page = await context.newPage();
  for (const [oldPath, target] of topicRedirects(notes)) {
    await page.goto(oldPath, {waitUntil:'commit'});
    await page.waitForURL(baseURL + target);
    check(await page.locator('#note-list').isVisible(), '禁用脚本时旧书签进入笔记库 ' + oldPath);
  }
  await page.goto(samples.ethercat);
  check(await page.locator('[data-step]').first().isVisible() && await page.locator('[data-question]').first().isVisible(),
    '禁用脚本仍可浏览学习路线和工程问题');
  await page.locator('[data-step]').first().click();
  check(await page.locator('.reader-content').isVisible() && new URL(page.url()).hash.length > 1, '静态学习步骤直达小节');
  await page.goto(ether);
  const article = await page.locator('.reader-content').textContent();
  check(article.includes('1.1.1 线缆冗余的作用') && article.length > 10000, '无脚本打开完整长文');
  await page.locator('.reader-toc summary').click();
  check(await page.locator('.reader-toc nav').isVisible(), '无脚本目录展开');
  await page.goto('/notes/');
  check(await page.locator('.note-row').count() > 0, '无脚本目录可阅读');
  await context.close();
}

/******************************************************************************
- brief     : 模拟索引首次加载中断，解除阻断后再次搜索。
- param     : [in] page - 单独的本地查询页面
- Return    : 验证重试结果后结束
- Note      : None
 ******************************************************************************/
async function recovery(page) {
  await page.route('**/pagefind/**', blockIndex);
  await page.goto('/search/?q=ethercat&page=2');
  await page.locator('#search-retry').waitFor();
  await page.unroute('**/pagefind/**', blockIndex);
  await page.locator('#search-retry').click();
  await page.waitForFunction(searchComplete, 'ethercat');
  check(await page.locator('#search-results a').count() > 0, '搜索索引失效后可以重试');
  check(new URL(page.url()).searchParams.get('page') === '2', '重试保持失败前的搜索页码');
}

/******************************************************************************
- brief     : 拦截本地测试上下文中的搜索索引请求。
- param     : [in] route - Playwright 资源请求
- Return    : 网络中断的模拟结果
- Note      : None
 ******************************************************************************/
function blockIndex(route) {
  return route.abort();
}

/******************************************************************************
- brief     : 收集客户端异常，不记录笔记内容。
- param     : [in] error - 页面运行期异常
- Return    : None
- Note      : None
 ******************************************************************************/
function captureError(error) {
  report.errors.push('浏览器脚本错误 ' + error.name + ' ' + error.message.slice(0,100));
}

/******************************************************************************
- brief     : 核对此时能否直接点击文末的返回页首链接
- param     : None
- Return    : 链接中心命中且已到页面底部时返回 true
- Note      : 检查实际点击区域，避免暂未展开的长列表遮挡页脚
 ******************************************************************************/
function canGoToTop() {
  const link = document.querySelector('.reader-end a[href="#main"]');
  const rect = link.getBoundingClientRect();
  const actual = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
  return link.contains(actual) && document.documentElement.scrollHeight - scrollY - innerHeight < 2;
}

/******************************************************************************
- brief     : 复核长文中从页首快速到页尾、再回到页首的键盘操作
- param     : [in] page - 独立的移动端测试页
- Return    : 检查结束后完成
- Note      : 覆盖文末参考链接和表格加载时的触控目标
 ******************************************************************************/
async function checkFooter(page) {
  await page.setViewportSize({width:412, height:823});
  await page.goto(ether);
  const audit = await new AxeBuilder({page}).withRules(['target-size']).analyze();
  check(audit.violations.length === 0, '长文参考资料和页尾链接保留独立的触摸区域');
  await page.keyboard.press('Control+End');
  await page.waitForFunction(canGoToTop, null, {timeout:4500});
  check(await page.evaluate(canGoToTop), '从文首按 Ctrl+End 可以直接点击回到顶部');
  await page.locator('.reader-end a[href="#main"]').click();
  await page.waitForURL(baseURL + ether + '#main');
  check(await page.evaluate(currentY) < 90, '点击长文页尾返回链接回到正文开头');
}

const browser = await chromium.launch({
  channel: process.env.BLOG_BROWSER || 'chrome',
  headless: true,
  args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1', '--disable-background-networking'],
});
report.browser = browser.version();
try {
  const context = await browser.newContext({baseURL, colorScheme:'light', viewport:{width:390,height:844}});
  await context.addInitScript(isolatedClipboard);
  const page = await context.newPage();
  page.setDefaultTimeout(9000);
  page.on('pageerror', captureError);
  await home(page);
  await search(page);
  console.log('检索与导航检查', report.search);
  await bookmarks(page);
  await reader(page);
  await directoryReading(page);
  await libraryReading(page);
  await filterRecovery(page);
  await staticReading(browser);
  await recovery(await context.newPage());
  console.log('旧书签、正文、打印及错误恢复完成');
  await context.close();
  const screens = await browser.newContext({baseURL, colorScheme:'light'});
  const layoutPage = await screens.newPage();
  layoutPage.on('pageerror', captureError);
  for (const width of [390,1440,320,768]) await layout(layoutPage, width, 'light', width === 390 || width === 1440);
  await layout(layoutPage,390,'dark',true);
  await layout(layoutPage,1440,'dark',true);
  await checkFooter(layoutPage);
  await screens.close();
  /* 1440 × 960 的桌面以两倍缩放布局时，等效 CSS 视口为 720 × 480。 */
  const scaled = await browser.newContext({baseURL, deviceScaleFactor: 2});
  await layout(await scaled.newPage(),720,'light',false,480);
  report.zoom = {mode:'等效 CSS 视口', ratio:2, physical:[1440,960], css:[720,480]};
  await scaled.close();
  await network(browser);
} catch (error) {
  report.errors.push(error.message.slice(0,300));
  throw error;
} finally {
  await browser.close();
  writeFileSync('reports/browser.json', JSON.stringify(report,null,2) + '\n');
  console.log('浏览器检查通过 ' + report.checks.length + ' 项，问题 ' + report.errors.length + ' 项');
}
if (report.errors.length) {
  console.error(report.errors);
  process.exitCode = 1;
}
