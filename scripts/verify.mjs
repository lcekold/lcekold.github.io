import {readFileSync, statSync, writeFileSync} from 'node:fs';
import {isDeepStrictEqual} from 'node:util';
import {gzipSync} from 'node:zlib';
import {parseHTML, DOMParser} from 'linkedom';
import {collectFiles} from '../src/lib/files.mjs';
import {containsCredential, pendingMedia} from '../src/lib/policy.mjs';
import {origin} from '../src/data/site.mjs';
import {browseUrl, directoryUrls, topicRedirects} from '../src/components/library/catalog.mjs';
import {libraryIndex} from '../src/components/library/filter.mjs';

const files = collectFiles('dist');
const failures = [];
const pages = new Map();
const fragments = new Map();
const measurements = {};
const migration = JSON.parse(readFileSync('reports/migration.json', 'utf8'));
const legacy = JSON.parse(readFileSync('dist/legacy.json', 'utf8'));
const counts = JSON.parse(readFileSync('.cache/counts.json', 'utf8'));
const notes = JSON.parse(readFileSync('.cache/notes.json', 'utf8'));
const directories = directoryUrls(notes);
const redirects = topicRedirects(notes);
const bookmarks = ['/topics/', '/topics/ethercat/', '/topics/freertos/', '/topics/firmware/'];
const hostname = new URL(origin).hostname;
const guides = new Map();
const notesByUrl = new Map();
const questionUrls = new Set();
for (const note of notes) notesByUrl.set(note.url, note);
for (const guide of JSON.parse(readFileSync('.cache/guides.json', 'utf8'))) {
  if (!guide.url || directories.get(guide.directory) !== guide.url || guides.has(guide.url)) {
    failures.push('学习路线目录不存在或重复');
  }
  guides.set(guide.url, guide);
  for (const question of guide.questions) questionUrls.add(question.url);
}
const media = new Set();
const allowedFiles = new Set(['index.html', '404.html', 'sitemap.xml', 'rss.xml', 'legacy.json', 'library.json', 'robots.txt']);
for (const path of bookmarks) allowedFiles.add(diskPath(path).slice(5));
const indexFiles = new Set([
  'pagefind.js', 'pagefind-entry.json', 'pagefind-worker.js', 'wasm.unknown.pagefind',
  'pagefind-highlight.js', 'pagefind-ui.js', 'pagefind-ui.css',
  'pagefind-modular-ui.js', 'pagefind-modular-ui.css', 'pagefind-component-ui.js', 'pagefind-component-ui.css',
]);
const samples = new Set(['/', '/notes/', '/notes/ethercat-redundancy/', '/notes/freertos-mutex/', '/notes/bootloader-app/']);
samples.add(browseUrl('工控/EtherCAT'));
const urls = new Set();
let links = 0;
let articles = 0;

/******************************************************************************
- brief     : 把页面网址对应到静态产物，统一处理带尾斜杠的目录页。
- param     : [in] path - 从站点根开始的 URL 路径
- Return    : 相对 dist 的磁盘文件名
- Note      : None
 ******************************************************************************/
function diskPath(path) {
  return 'dist' + (path.endsWith('/') ? path + 'index.html' : path);
}

/******************************************************************************
- brief     : 检查公开路径、内部资源大小写和待校验的章节。
- param     : [in] ref - 目标链接
              [in] from - 所在页面的网址
              [in] attribute - HTML 属性名
- Return    : None
- Note      : 仅在本机比对，不向外部图床发出请求。
 ******************************************************************************/
function checkLink(ref, from, attribute) {
  if (!ref) return;
  links++;
  let target;
  try {
    target = new URL(ref, origin + from);
  } catch {
    failures.push('非法网址 ' + from);
    return;
  }
  if (target.hostname === hostname && (target.pathname === '/topics' || target.pathname.startsWith('/topics/'))) {
    failures.push('站内链接仍指向旧专题 ' + from);
    return;
  }
  if (target.origin !== origin) {
    if (!['https:', 'http:', 'mailto:', 'tel:'].includes(target.protocol) ||
        (attribute === 'src' && target.protocol !== 'https:')) failures.push('资源协议错误 ' + from);
    return;
  }
  const dest = diskPath(target.pathname);
  if (!files.has(dest)) {
    failures.push('站内目标缺失 ' + from + ' → ' + target.pathname);
    return;
  }
  if (dest.startsWith('dist/media/')) media.add(dest);
  if (!target.hash || !dest.endsWith('.html')) return;
  try {
    const id = decodeURIComponent(target.hash.slice(1));
    if (!fragments.has(dest)) fragments.set(dest, new Map());
    fragments.get(dest).set(id, from);
  } catch {
    failures.push('章节编码错误 ' + from);
  }
}

/******************************************************************************
- brief     : 统计同一首次导航内的样式和脚本压缩量、首页初始资源体积。
- param     : [in] document - 页面 DOM
              [in] path - 访问路径
              [in] html - 生产页面全文
- Return    : None
- Note      : 首页初始估算包含可见原始资源字节，真实网络传输由浏览器单独测量。
 ******************************************************************************/
function measure(document, path, html) {
  const resources = new Set();
  const sizes = {jsGzip: 0, cssGzip: 0, initialBytes: Buffer.byteLength(html)};
  let js = '';
  for (const el of document.querySelectorAll('script:not([src])')) js += el.textContent;
  let css = '';
  for (const el of document.querySelectorAll('style')) css += el.textContent;
  for (const node of document.querySelectorAll('[style]')) css += node.getAttribute('style');
  if (js) sizes.jsGzip += gzipSync(js).length;
  if (css) sizes.cssGzip += gzipSync(css).length;
  for (const el of document.querySelectorAll('script[src], link[rel="stylesheet"], link[rel="icon"], img:not([loading="lazy"])')) {
    const ref = el.getAttribute('href') || el.getAttribute('src');
    if (!ref || resources.has(ref)) continue;
    resources.add(ref);
    const file = diskPath(ref);
    if (!files.has(file)) {
      failures.push('首次导航引用了未计入预算的资源 ' + path);
      continue;
    }
    sizes.initialBytes += statSync(file).size;
    if (el.localName === 'script') sizes.jsGzip += gzipSync(readFileSync(file)).length;
    if (el.getAttribute('rel') === 'stylesheet') sizes.cssGzip += gzipSync(readFileSync(file)).length;
  }
  if (sizes.jsGzip > 80 * 1024 || sizes.cssGzip > 40 * 1024 || (path === '/' && sizes.initialBytes > 500 * 1024)) {
    failures.push('首屏资源超过预算 ' + path);
  }
  measurements[path] = sizes;
}

/******************************************************************************
- brief     : 核对旧书签的无脚本跳转、手动入口和规范网址是否指向同一份笔记目录。
- param     : [in] document - 旧地址的静态页面
              [in] path - 旧书签的站内路径
              [in] canonical - 页面声明的规范网址
- Return    : None
- Note      : 跳转页不得参与索引，也不能占用目标页面的规范网址。
 ******************************************************************************/
function verifyRedirect(document, path, canonical) {
  const target = redirects.get(path);
  const refresh = document.querySelectorAll('meta[http-equiv="refresh" i]');
  const anchors = document.querySelectorAll('a');
  const robots = document.querySelectorAll('meta[name="robots"]');
  if (!target || canonical !== origin + target
    || robots.length !== 1 || robots[0].getAttribute('content') !== 'noindex,follow'
    || refresh.length !== 1 || refresh[0].getAttribute('content') !== '0;url=' + target
    || anchors.length !== 1 || anchors[0].getAttribute('href') !== target || !anchors[0].textContent.trim()
    || document.querySelector('script, base, [data-pagefind-body]')) {
    failures.push('旧专题跳转页不符合要求 ' + path);
  }
}

/******************************************************************************
- brief     : 按公开清单核对学习步骤与工程问题的数量、顺序及目标文章。
- param     : [in] block - 目录首页的导读区域
              [in] kind - step 表示学习步骤，question 表示工程问题
              [in] entries - 预期的有序链接清单
              [in] path - 目录首页路径
- Return    : None
- Note      : 工程问题必须直达小节，目标锚点由全站链接检查统一验证。
 ******************************************************************************/
function verifyGuideLinks(block, kind, entries, path) {
  const anchors = block.querySelectorAll('a[data-' + kind + ']');
  if (anchors.length !== entries.length) {
    failures.push('导读链接数量与清单不符 ' + path);
    return;
  }
  for (const [index, entry] of entries.entries()) {
    const [article, fragment] = entry.url.split('#');
    if (!notesByUrl.has(article) || anchors[index].getAttribute('href') !== entry.url
      || (kind === 'question' && !fragment)) {
      failures.push('导读链接未指向指定的公开笔记或章节 ' + path);
    }
  }
}

/******************************************************************************
- brief     : 检查笔记库首页是否列出全部学习入口，并核对对应目录首页的导读。
- param     : [in] document - 页面 DOM
              [in] path - 当前页面的站内路径
- Return    : None
- Note      : 上级目录的汇总推荐不要求列出全部步骤。
 ******************************************************************************/
function verifyGuide(document, path) {
  if (path !== '/notes/' && !path.startsWith('/notes/browse/')) return;
  const guide = guides.get(path);
  if (!guide) {
    const seen = new Set();
    for (const link of document.querySelectorAll('a[data-route]')) {
      const url = link.getAttribute('href');
      if (!guides.has(url) || seen.has(url)) failures.push('学习入口重复或无效 ' + path);
      seen.add(url);
    }
    if (path === '/notes/' && seen.size !== guides.size) failures.push('笔记库首页缺少学习入口');
    for (const link of document.querySelectorAll('a[data-question]')) {
      if (!questionUrls.has(link.getAttribute('href'))) failures.push('推荐问题没有指向已收录的小节 ' + path);
    }
    return;
  }
  const blocks = document.querySelectorAll('[data-guide]');
  if (blocks.length !== 1) {
    failures.push('目录首页缺少导读或重复展示导读 ' + path);
    return;
  }
  const steps = [];
  for (const route of guide.routes) steps.push(...route.steps);
  verifyGuideLinks(blocks[0], 'step', steps, path);
  verifyGuideLinks(blocks[0], 'question', guide.questions, path);
}

/******************************************************************************
- brief     : 检查每页语言、规范地址、结构、正文风险和链接。
- param     : [in] file - 生成目录中的 HTML 路径
- Return    : None
- Note      : 收集页面锚点后再统一检查跨页跳转。
 ******************************************************************************/
function verifyPage(file) {
  const html = readFileSync(file, 'utf8');
  const {document} = parseHTML(html);
  const path = file.slice(4).replace(/index\.html$/u, '');
  const canonicals = document.querySelectorAll('link[rel="canonical"]');
  const canonical = canonicals[0]?.getAttribute('href');
  if (document.querySelector('html')?.getAttribute('lang') !== 'zh-CN' || !document.title || !document.querySelector('meta[name="description"]')?.getAttribute('content')) {
    failures.push('页面元数据不完整 ' + path);
  }
  if (document.querySelectorAll('h1').length !== 1 || document.querySelectorAll('main').length !== 1) failures.push('主标题或正文数量不正确 ' + path);
  if (canonicals.length !== 1) failures.push('规范网址数量不正确 ' + path);
  if (path.startsWith('/topics/')) {
    verifyRedirect(document, path, canonical);
  } else {
    if (!canonical || (path !== '/404.html' && canonical !== origin + path) || urls.has(canonical)) {
      failures.push('规范网址重复或错误 ' + path);
    }
    urls.add(canonical);
    if (document.querySelector('meta[http-equiv="refresh" i]')) failures.push('普通页面出现自动跳转 ' + path);
  }
  verifyGuide(document, path);
  if (containsCredential(html)) {
    failures.push('页面含高风险字段 ' + path);
  }
  if (document.querySelectorAll('script[src^="http"],script[src^="//"],iframe,object,embed,.reader-content script').length) {
    failures.push('出现外部脚本或未经许可的嵌入内容 ' + path);
  }
  if (document.querySelectorAll('[data-pagefind-body]').length) {
    articles++;
    const note = notesByUrl.get(path);
    const searchTitle = document.querySelector('[data-pagefind-meta="title[content]"]')?.getAttribute('content');
    if (!document.querySelector('.reader-content')) failures.push('缺少笔记正文 ' + path);
    if (!note || document.querySelector('article h1')?.textContent !== note.title
      || searchTitle !== (note.listTitle ?? note.title)) {
      failures.push('正文或搜索标题与笔记清单不一致 ' + path);
    }
  }
  const ids = new Set();
  for (const element of document.querySelectorAll('[id]')) {
    const id = element.getAttribute('id');
    if (ids.has(id)) failures.push('页面锚点重复 ' + path);
    ids.add(id);
  }
  pages.set(file, ids);
  for (const el of document.querySelectorAll('[href], [src], [data-original], [srcset]')) {
    const node = el;
    for (const attr of ['href', 'src', 'data-original']) {
      const value = node.getAttribute(attr);
      if (!value || (el.localName === 'link' && node.getAttribute('rel') === 'canonical')) continue;
      checkLink(value, path, attr);
    }
    if (!node.getAttribute('srcset')) continue;
    for (const source of node.getAttribute('srcset').split(',')) checkLink(source.trim().split(/\s/u)[0], path, 'src');
  }
  for (const img of document.querySelectorAll('img[src^="/media/"]')) {
    if (!img.getAttribute('width') || !img.getAttribute('height')) failures.push('本地图片没有预留尺寸 ' + path);
  }
  if (samples.has(path)) measure(document, path, html);
}

/******************************************************************************
- brief     : 确认迁移清单中的公开项、草稿、个人旧入口与搜索范围一致。
- param     : None
- Return    : None
- Note      : 只在本地报告错误种类，不在 CI 输出待审材料名称。
 ******************************************************************************/
function verifyInventory() {
  const sources = new Set();
  const allowedUrls = new Set();
  for (const row of migration) {
    if (sources.has(row.source) || Boolean(row.url) === Boolean(row.reason)) failures.push('迁移清单中的记录重复或不完整');
    sources.add(row.source);
    if (row.url) {
      allowedUrls.add(row.url);
      if (!pages.has(diskPath(row.url))) failures.push('文章未生成 ' + row.url);
      const note = notesByUrl.get(row.url);
      if (note && row.titleSource !== '元数据' && note.title !== note.filename) {
        failures.push('未指定标题的笔记没有沿用文件名 ' + row.url);
      }
    }
    if (row.source.startsWith('blog/') && legacy[row.source] !== row.url) failures.push('旧书签与迁移清单不一致');
  }
  for (const source of [...collectFiles('blog'), ...collectFiles('projects')]) {
    if (/\.md$/iu.test(source) && !sources.has(source)) failures.push('迁移清单遗漏了源文件');
  }
  for (const file of pages.keys()) {
    if (/^dist\/(?:projects|notes)\/(?!browse\/)[^/]+\/index\.html$/u.test(file)
      && !allowedUrls.has(file.slice(4, -10))) failures.push('出现清单外的文章页面');
  }
  for (const path of bookmarks) {
    if (!pages.has(diskPath(path))) failures.push('缺少旧专题跳转页 ' + path);
  }
  if (!counts.projects && pages.has('dist/projects/index.html')) failures.push('空项目栏目不应生成');
  const library = JSON.parse(readFileSync('dist/library.json', 'utf8'));
  if (!isDeepStrictEqual(library, libraryIndex(notes, guides.values()))) failures.push('笔记库筛选索引与公开清单不一致');
  const search = JSON.parse(readFileSync('dist/pagefind/pagefind-entry.json', 'utf8'));
  const indexed = search.languages['zh-cn']?.page_count ?? 0;
  if (indexed !== counts.notes || articles !== counts.notes || notes.length !== counts.notes) failures.push('中文索引与公开笔记数量不一致');
  const feed = new DOMParser().parseFromString(readFileSync('dist/rss.xml', 'utf8'), 'text/xml');
  const sitemap = new DOMParser().parseFromString(readFileSync('dist/sitemap.xml', 'utf8'), 'text/xml');
  if (feed.querySelectorAll('item').length !== counts.notes + counts.projects) failures.push('订阅条目数与公开清单不符');
  for (const el of feed.querySelectorAll('item link')) {
    const path = el.textContent.slice(origin.length);
    if (!allowedUrls.has(path)) failures.push('出现清单外订阅项');
    const note = notesByUrl.get(path);
    if (note && el.parentElement.querySelector('title')?.textContent !== note.title) {
      failures.push('订阅标题与笔记清单不一致 ' + path);
    }
  }
  const expected = new Set(['/', '/notes/', '/about/', ...directories.values(), ...allowedUrls]);
  if (counts.projects) expected.add('/projects/');
  for (const el of sitemap.querySelectorAll('loc')) {
    const link = el.textContent;
    if (!urls.has(link) || !expected.delete(link.slice(origin.length))) failures.push('站点地图存在重复或无效的网址');
  }
  for (const url of expected) failures.push('站点地图缺少公开页面 ' + url);
}

/******************************************************************************
- brief     : 限定本次锁定版本会生成的网页、字体、图片与中文搜索资源。
- param     : [in] path - 相对发布根目录的文件名
- Return    : 符合静态产物规则时返回 true
- Note      : 搜索分片与索引必须放在各自的目录内，不能混入原稿或其他文件。
 ******************************************************************************/
function approvedOutput(path) {
  if (allowedFiles.has(path)) return true;
  if (path.startsWith('pagefind/')) {
    const name = path.slice('pagefind/'.length);
    return indexFiles.has(name) || /^pagefind\.zh-cn_[a-f\d]+\.pf_meta$/u.test(name)
      || /^fragment\/zh-cn_[a-f\d]+\.pf_fragment$/u.test(name)
      || /^index\/zh-cn_[a-f\d]+\.pf_index$/u.test(name);
  }
  return /^(?:notes|projects|about|search)\/(?:[a-z\d-]+\/)*index\.html$/u.test(path)
    || /^_astro\/[\w.-]+\.(?:css|js|svg|woff2?|ttf|png)$/u.test(path)
    || /^_astro\/github-avatar\.[\w-]{8}\.jpg$/u.test(path)
    || /^media\/[a-f\d]{20}(?:-\w+)?\.(?:png|jpg|webp|gif|avif|svg)$/u.test(path);
}

for (const file of files) {
  if (!approvedOutput(file.slice(5))) {
    failures.push('发布目录存在未许可的文件类型或路径');
  }
  if (/\.html$/u.test(file)) verifyPage(file);
  if (/\.(?:css|js|xml|json|svg)$/u.test(file) && containsCredential(readFileSync(file, 'utf8'))) failures.push('资源中出现高风险字段');
}
for (const file of files) {
  if (!file.startsWith('dist/media/')) continue;
  if (pendingMedia.has(file.slice(11, 31)) || !media.has(file)) failures.push('存在待审或未被引用的配图');
}
for (const [target, references] of fragments) {
  for (const [id, from] of references) if (!pages.get(target)?.has(id)) failures.push('失效章节 ' + from + ' → ' + target);
}
verifyInventory();
const report = {pages: pages.size, articles, links, media: media.size, measurements, failures};
writeFileSync('reports/verification.json', JSON.stringify(report, null, 2) + '\n');
if (failures.length) {
  console.error([...new Set(failures)].slice(0, 12).join('\n'));
  throw new Error('产物检查失败 ' + failures.length + ' 项，详见 reports/verification.json');
}
console.log('检查通过 · ' + pages.size + ' 页 · ' + articles + ' 篇可检索笔记 · ' + links + ' 处链接与配图');
