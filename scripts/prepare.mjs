import {existsSync, lstatSync, mkdirSync, rmSync, writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {catalogFiles, collectFiles} from '../src/lib/catalog.mjs';
import {fingerprint, pendingMedia} from '../src/lib/policy.mjs';
import {guidePlans} from '../src/data/guides.mjs';
import {buildGuides, guideFor} from '../src/lib/guides.mjs';
import {libraryIndex} from '../src/components/library/filter.mjs';
import {publishIndexes} from '../src/lib/feeds.mjs';
import {renderMarkdown} from '../src/lib/markdown/index.mjs';
import {
  localTarget, indexImages, featuredImages, externalURL, outputImage, renderDiagram,
} from '../src/lib/media.mjs';

/******************************************************************************
- brief     : 只清理构建器上次生成的目录，防止移动或撤下的文章和配图再次发布。
- param     : None
- Return    : None
- Note      : 路径固定在当前项目内，遇到目录链接或运行位置异常则停止。
 ******************************************************************************/
function resetOutput() {
  if (process.cwd() !== fileURLToPath(new URL('../', import.meta.url)).slice(0, -1)) {
    throw new Error('请从博客仓库根目录运行构建');
  }
  for (const dir of ['.cache', '.cache/public', '.cache/content', '.cache/previews-v1', 'dist', 'reports', 'blog', 'projects', 'img']) {
    if (existsSync(dir) && lstatSync(dir).isSymbolicLink()) throw new Error('禁止目录链接 ' + dir);
  }
  for (const dir of ['.cache/public', '.cache/content', 'dist']) {
    const target = resolve(dir);
    if (!target.startsWith(process.cwd() + (process.platform === 'win32' ? '\\' : '/'))) throw new Error('输出目录越界');
    rmSync(target, {recursive: true, force: true});
  }
  for (const dir of ['.cache/public/media', '.cache/content', 'reports']) mkdirSync(dir, {recursive: true});
}

/******************************************************************************
- brief     : 保存本地检查报告或交给静态构建器读取的 JSON。
- param     : [in] file - 已确定的本地文件路径
              [in] value - 可序列化数据
- Return    : None
- Note      : 只有明确写入 .cache/public 的文件会被复制到站点。
 ******************************************************************************/
function save(file, value) {
  writeFileSync(file, JSON.stringify(value, null, file.startsWith('reports/') ? 2 : 0) + '\n');
}

/******************************************************************************
- brief     : 收集文章实际使用的站内链接与图片，阻止待审材料和任意文件进入产物。
- param     : [in] item - 公开笔记元数据
              [in] body - 本次读取的正文
              [in,out] context - 构建清单、资源及问题记录
- Return    : 当前文章经过渲染的章节数组
- Note      : 未通过检查的链接只保留可读文字，站内断链与缺图会阻止打包。
 ******************************************************************************/
function prepareArticle({item, body}, context) {
  const {source, slug} = item;
  const {files, catalog, images, used, issues, remote} = context;

  /******************************************************************************
- brief     : 在本地报告中记录问题位置，避免在构建日志中打印正文。
- param     : [in] kind - 检查类别
              [in] detail - 简短错误或路径提示
- Return    : None
- Note      : None
 ******************************************************************************/
  function issue(kind, detail = '') {
    issues.push({source, kind, detail: String(detail).slice(0, 180)});
  }

  /******************************************************************************
- brief     : 将文内 Markdown 链接转换为公开页面地址。
- param     : [in] url - 已清洗的原文地址
- Return    : 可导航网址，失效或未公开的内容返回 null
- Note      : None
 ******************************************************************************/
  function resolveLink(url) {
    if (url.startsWith('#')) return url;
    if (/^https?:|^\/\//iu.test(url)) return externalURL(url);
    const local = localTarget(source, url, files);
    if (local && catalog.legacy.has(local.path)) return catalog.legacy.get(local.path) + local.hash;
    if (local && images.has(local.path) && !pendingMedia.has(images.get(local.path).digest)
      && (!local.path.startsWith('projects/') || source.startsWith('projects/'))) {
      used.add(local.path);
      return images.get(local.path).asset.original;
    }
    if (local) issue('不公开的链接');
    else if (/\.md(?:$|#|\?)/iu.test(url)) issue('缺少笔记');
    else issue('历史非网页链接');
    return null;
  }

  /******************************************************************************
- brief     : 记录远程图床来源，查找原稿旁的配图并限定可发布资源。
- param     : [in] url - 原文的图片地址
- Return    : 可发布的图片描述，非法或缺失的图片返回 null
- Note      : None
 ******************************************************************************/
  function resolveImage(url) {
    if (/^https?:|^\/\//iu.test(url)) {
      /* 旧 SQL 教程的自有图床域名中混有一个空格。只修正这一种已核实的拼写。 */
      const address = url.replace(/^https:\/\/cd(?: |%20)n\.jsdelivr\.net\/gh\/lcekold\/blogimage@main\//iu,
        'https://cdn.jsdelivr.net/gh/lcekold/blogimage@main/');
      const src = externalURL(address, true);
      if (!src) {
        issue('历史远程图片地址无效');
        return null;
      }
      const host = new URL(src).hostname;
      remote[host] = (remote[host] ?? 0) + 1;
      return {src};
    }
    const target = localTarget(source, url, files);
    if (!target || !images.has(target.path)) {
      issue('配图缺失或未授权');
      return null;
    }
    const file = target.path;
    if (pendingMedia.has(images.get(file).digest)) {
      issue('原图待审', images.get(file).digest);
      return null;
    }
    if (file.startsWith('projects/') && !source.startsWith('projects/')) {
      issue('配图缺失或未授权');
      return null;
    }
    used.add(file);
    return images.get(file).asset;
  }

  /* 《Ethercat概述》的旧手写目录缺少起始标签，且五个小节已不存在。
     仅在旧列表结构完全匹配时由真实标题目录接管导航，保留原文及其余锚点。 */
  if (slug === 'ethercat-intro') {
    const oldList = /^(# EtherCAT 概述\r?\n)<summary>展开完整目录<\/summary>\r?\n(?:[ \t]*- \[[^\r\n]+\]\(#sec-[\d-]+\)\r?\n|\r?\n)+<\/details>/u;
    body = body.replace(oldList, '$1');
  }
  const content = renderMarkdown(body, {
    source, title: item.title, issue, resolveLink, resolveImage, renderDiagram,
  });
  save('.cache/content/' + slug + '.json', content);
  return content.headings;
}

resetOutput();
const files = new Set();
for (const folder of ['blog', 'img', 'projects']) collectFiles(folder, files);
const catalog = catalogFiles(files);
save('reports/migration.json', catalog.rows);
const images = await indexImages(files);
const context = {catalog, files, images, issues: [], used: new Set(), remote: Object.create(null)};
const projects = {};
const notes = [];
const headings = new Map();
for (const entry of catalog.entries) {
  const {item} = entry;
  const sections = prepareArticle(entry, context);
  if (item.source.startsWith('projects/')) projects[item.slug] = item;
  else {
    notes.push({...item, order: notes.length});
    headings.set(item.slug, sections);
  }
}
const guides = buildGuides(guidePlans, notes, headings);
for (const note of notes) note.guide = guideFor(note.directory, guides);
const index = libraryIndex(notes, guides);

const gallery = [];
for (const file of featuredImages) {
  if (!context.used.has(file)) continue;
  const {thumb, original, width, height} = images.get(file).asset;
  gallery.push({thumb, original, width, height});
}
save('reports/content-issues.json', context.issues);
save('reports/media.json', {
  imageCount: images.size, used: [...context.used], remote: context.remote,
});
let errors = 0;
for (const {kind, source} of context.issues) {
  if (kind !== '配图缺失或未授权' && kind !== '缺少笔记') continue;
  console.error(kind + ' · ' + source);
  errors++;
}
if (errors) throw new Error('修复本地资源后再构建，详见 reports/content-issues.json');
for (const source of context.used) await outputImage(images.get(source));
save('.cache/notes.json', notes);
save('.cache/projects.json', projects);
save('.cache/guides.json', guides);
save('.cache/public/library.json', index);
save('.cache/counts.json', {
  projects: Object.keys(projects).length, notes: notes.length, indexVersion: fingerprint(JSON.stringify(index)),
});
save('.cache/gallery.json', gallery);
save('.cache/public/legacy.json', Object.fromEntries(catalog.legacy));
publishIndexes(notes, Object.values(projects));
console.log('公开笔记 ' + notes.length + ' 篇，项目 ' + Object.keys(projects).length +
  ' 个，已引用本地图片 ' + context.used.size + ' 张。');
