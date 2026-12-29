import {readFileSync} from 'node:fs';
import {posix} from 'node:path';
import {analyzeMarkdown} from './markdown/index.mjs';
import {allowed, articleId, permittedPath, reviewText, splitFrontmatter} from './policy.mjs';
import {selection, moved} from '../data/selection.mjs';
import {topics} from '../data/site.mjs';

const about = 'blog/ABOUT/About Me.md';
const bySource = new Map();
const series = new Map();
for (const item of selection) bySource.set(item.source, item);
for (const topic of topics) {
  for (const slug of topic.notes) series.set(slug, {title: topic.title, url: '/topics/' + topic.slug + '/'});
}

export {collectFiles} from './files.mjs';

/******************************************************************************
- brief     : 对旧笔记和案例采取不同的公开规则，草稿和待审材料不进入后续渲染。
- param     : [in] source - 原始路径
              [in] body - 纯正文
              [in] meta - YAML 数据
              [in] raw - 原始文件文本
- Return    : 排除原因，允许收录时返回空字符串
- Note      : None
 ******************************************************************************/
function exclusion(source, body, meta, raw) {
  if (!body.trim()) return '空白笔记';
  if (meta.draft || meta.public === false) return '草稿或未公开';
  if (source.startsWith('projects/')) {
    if (meta.public !== true) return '尚未确认公开案例';
    for (const field of ['title', 'summary', 'role', 'decision', 'result', 'evidence']) {
      if (typeof meta[field] !== 'string' || !meta[field].trim()) return '项目材料不完整';
    }
  }
  return reviewText(source) || reviewText(raw);
}

/******************************************************************************
- brief     : 按目录和正文生成标题与摘要，保留评审确认的展示名称。
- param     : [in] source - 原文相对路径
              [in] body - Markdown 正文
              [in] meta - 可选的元数据
              [in,out] row - 本地迁移记录
- Return    : 公开路由及列表元数据，不包含整篇正文
- Note      : None
 ******************************************************************************/
function metadata(source, body, meta, row) {
  const project = source.startsWith('projects/');
  let original = source;
  for (const [oldPath, newPath] of moved) if (newPath === source) original = oldPath;
  const chosen = bySource.get(original) ?? bySource.get(source);
  const {title: heading, summary, empty} = analyzeMarkdown(body);
  if (empty && !meta.summary?.trim()) return null;
  const filename = posix.basename(source).slice(0, -3);
  const directory = posix.dirname(source).split('/').slice(1).join('/');
  const category = project ? '项目' : source.split('/')[1];
  const slug = articleId(original, meta.slug ?? chosen?.slug);
  if (priority.has(slug) && chosen?.slug !== slug) throw new Error('地址冲突，精选文章保留地址 ' + source);
  const title = meta.title?.trim() || chosen?.title || heading || filename;
  row.titleSource = meta.title?.trim() ? '元数据' : chosen ? '评审选读' : heading ? '唯一一级标题' : '文件名';
  const item = {
    slug, source, title, category, directory, filename,
    url: (project ? '/projects/' : '/notes/') + slug + '/',
    customSummary: Boolean(meta.summary?.trim() || chosen?.summary),
    lead: meta.summary?.trim() ? undefined : chosen?.lead,
    summary: meta.summary?.trim() || chosen?.summary || summary || category + ' · ' + filename,
    tags: meta.tags ?? [], date: meta.date, updated: meta.updated, topic: series.get(slug),
  };
  if (project) {
    for (const field of ['role', 'decision', 'result', 'evidence']) item[field] = meta[field].trim();
  }
  return item;
}

/******************************************************************************
- brief     : 检查地址和旧路径的唯一性，同名文件依据完整路径区分。
- param     : [in,out] catalog - 已收录的内容及旧书签映射
              [in] item - 待加入的公开文章
              [in] body - 文章正文
- Return    : None
- Note      : 遇到重复地址或旧路径立即中止构建，避免覆盖现有页面。
 ******************************************************************************/
function addArticle(catalog, item, body) {
  const {routes, entries, legacy} = catalog;
  const key = item.slug.toLowerCase();
  if (routes.has(key)) throw new Error('地址冲突 ' + routes.get(key) + ' 与 ' + item.source);
  routes.set(key, item.source);
  if (item.source.startsWith('blog/')) legacy.set(item.source, item.url);
  entries.push({item, body});
}

/******************************************************************************
- brief     : 汇总每个文件的去向，个人旧入口与待审文件均不生成正文。
- param     : [in] files - 按真实大小写枚举的本地文件集合
- Return    : 包含公开文章、路由、旧书签和逐文件迁移清单的对象
- Note      : 拒绝无效 UTF-8，待审材料及其正文仅留在本机。
 ******************************************************************************/
export function catalogFiles(files) {
  const catalog = {entries: [], rows: [], routes: new Map(), legacy: new Map()};
  for (const source of files) {
    if (!/^(blog|projects)\/.+\.md$/iu.test(source)) continue;
    const data = readFileSync(source);
    const row = {source, bytes: data.length};
    catalog.rows.push(row);
    if (source === about) {
      row.url = '/about/';
      row.status = '个人页';
      catalog.legacy.set(source, row.url);
      continue;
    }
    if (source.startsWith('blog/') && !allowed.has(source.split('/')[1])) {
      row.reason = '未授权的目录';
      continue;
    }
    if (!permittedPath(source)) {
      row.reason = '工作或项目材料待审';
      continue;
    }
    const text = new TextDecoder('utf-8', {fatal: true}).decode(data);
    const {meta, body} = splitFrontmatter(text, source);
    const reason = exclusion(source, body, meta, text);
    if (reason) {
      row.reason = reason;
      continue;
    }
    const item = metadata(source, body, meta, row);
    if (!item) {
      row.reason = '空白笔记';
      continue;
    }
    addArticle(catalog, item, body);
    row.url = item.url;
    row.status = '已收录';
  }
  for (const [oldPath, current] of moved) {
    if (files.has(oldPath) || !permittedPath(oldPath) || catalog.legacy.has(oldPath) || !catalog.legacy.has(current)) {
      throw new Error('请核对迁移映射 ' + oldPath);
    }
    catalog.legacy.set(oldPath, catalog.legacy.get(current));
  }
  catalog.entries.sort(compareArticles);
  labelDuplicates(catalog.entries);
  return catalog;
}

/******************************************************************************
- brief     : 只给同一目录下重名的笔记补充文件名，便于读者从列表中辨认。
- param     : [in,out] entries - 通过公开范围检查的文章
- Return    : None
- Note      : 不修改作者的文章标题和原文。
 ******************************************************************************/
function labelDuplicates(entries) {
  const firstByTitle = new Map();
  for (const {item} of entries) {
    const key = item.directory + '\0' + item.title;
    const first = firstByTitle.get(key);
    if (!first) {
      firstByTitle.set(key, item);
      continue;
    }
    for (const note of [first, item]) {
      if (note.filename !== note.title) note.listTitle = note.filename + ' · ' + note.title;
    }
  }
}

const byDirectory = new Intl.Collator('zh-Hans-CN', {numeric: true, sensitivity: 'variant'});
const priority = new Map();
for (const [index, item] of selection.entries()) priority.set(item.slug, index);

/******************************************************************************
- brief     : 先展示精选笔记，其余按原始目录与文件编号排列。
- param     : [in] a - 前一个文章记录
              [in] b - 后一个文章记录
- Return    : 负数表示前者先显示，正数表示后者先显示，零代表顺序相同
- Note      : None
 ******************************************************************************/
function compareArticles(a, b) {
  const topA = priority.get(a.item.slug) ?? Infinity;
  const topB = priority.get(b.item.slug) ?? Infinity;
  if (topA !== topB) return topA - topB;
  return byDirectory.compare(a.item.source, b.item.source);
}
