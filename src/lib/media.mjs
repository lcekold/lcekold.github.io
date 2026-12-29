import {existsSync, mkdirSync, copyFileSync, readFileSync, writeFileSync} from 'node:fs';
import {posix} from 'node:path';
import sharp from 'sharp';
import {renderMermaidSVG} from 'beautiful-mermaid';
import {fingerprint, permittedPath} from './policy.mjs';

export const featuredImages = [
  'img/ethercat/冗余/Ethercat线形连接.jpg',
  'img/ethercat/冗余/线形连接线缆断连.jpg',
  'img/ethercat/冗余/线缆冗余方案.jpg',
];

/******************************************************************************
- brief     : 按源文档所在目录解析本地链接，保留文件名里的特殊字符。
- param     : [in] source - 源文件完整相对路径
              [in] url - Markdown 或 HTML 地址
              [in] files - 记录大小写的本地文件集合
- Return    : 本地文件名与锚点，路径无效时返回 null
- Note      : 先检查完整文件名再切分片段，避免把 MQTT 文件名中的井号误当作定位符。
 ******************************************************************************/
export function localTarget(source, url, files) {
  if (!url || /^[a-z][a-z0-9+.-]*:|^\/\//iu.test(url)) return null;
  /* 文件名本身可以含井号。优先尝试最长的文件名，其余部分作为章节定位。 */
  let end = url.length;
  for (; end > 0; end = url.lastIndexOf('#', end - 1)) {
    const value = url.slice(0, end);
    let decoded;
    try {
      decoded = decodeURIComponent(value.split('?')[0]);
    } catch {
      continue;
    }
    if (/[:\\\0]|^\/\//u.test(decoded)) return null;
    const base = decoded.startsWith('/') ? '' : posix.dirname(source);
    const resolved = posix.normalize(posix.join(base, decoded.replace(/^\//u, '')));
    if (!files.has(resolved)) continue;
    const fragment = url.indexOf('#', Math.min(end, url.split('?')[0].length));
    return {path: resolved, hash: fragment < 0 ? '' : url.slice(fragment)};
  }
  return null;
}

/******************************************************************************
- brief     : 限制远程资源的协议和凭据，避免把私有主机信息写进访问地址。
- param     : [in] raw - 原文地址
              [in] image - 是否为图片
- Return    : 可公开的绝对地址，无法安全解析时返回 null
- Note      : 构建时不发起远程请求。
 ******************************************************************************/
export function externalURL(raw, image = false) {
  try {
    const url = new URL(raw.startsWith('//') ? 'https:' + raw : raw);
    if (url.protocol !== 'https:' && (image || url.protocol !== 'http:')) return null;
    if (url.username || url.password || /^(?:localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(?:1[6-9]|2\d|3[01])\.|\[)/iu.test(url.hostname)) return null;
    for (const key of url.searchParams.keys()) {
      if (/^(?:password|secret|token|access_token|api_key|client_secret|auth|signature)$/iu.test(key)) return null;
    }
    return url.href;
  } catch {
    return null;
  }
}

/******************************************************************************
- brief     : 从候选图片读取真实格式、方向和尺寸，用于静态布局。
- param     : [in] source - 已通过路径检查的图片
- Return    : 包含指纹和显示尺寸的记录，格式不符合要求时返回 null
- Note      : 仅访问本机常规文件，本阶段不复制附件。
 ******************************************************************************/
async function imageInfo(source) {
  const data = readFileSync(source);
  const info = await sharp(data).metadata();
  const format = info.format === 'heif' && info.compression === 'av1' ? 'avif' : info.format;
  if (!['jpeg', 'png', 'webp', 'gif', 'avif'].includes(format)) return null;
  const {width, height} = info.autoOrient ?? info;
  const digest = fingerprint(data);
  const ext = format === 'jpeg' ? 'jpg' : format;
  const original = '/media/' + digest + '.' + ext;
  const scaled = width > 960 && data.length > 140000 && !info.pages;
  const src = scaled ? '/media/' + digest + '-960.webp' : original;
  const asset = {src, width, height, original};
  if (scaled && width > 1400) asset.srcset = src + ' 960w, /media/' + digest + '-1400.webp 1400w';
  if (featuredImages.includes(source)) asset.thumb = '/media/' + digest + '-thumb.webp';
  return {source, digest, asset, metadata: Boolean(info.exif || info.xmp || info.iptc || info.comments?.length)};
}

/******************************************************************************
- brief     : 为允许目录中的候选图片建立区分大小写的索引。
- param     : [in] files - 仓库相对路径集合
- Return    : 从相对路径到图片描述的映射
- Note      : 排除格式未知的资源，若公开笔记引用此类资源则由引用检查拦截。
 ******************************************************************************/
export async function indexImages(files) {
  const images = new Map();
  for (const file of files) {
    if (!/\.(?:png|jpg|jpeg|gif|webp|avif)$/iu.test(file) || !permittedPath(file)) continue;
    let entry;
    try {
      entry = await imageInfo(file);
    } catch {
      continue;
    }
    if (entry) images.set(file, entry);
  }
  return images;
}

/******************************************************************************
- brief     : 只给已引用图片生成全分辨率文件、预览和首页小图。
- param     : [in] entry - 包含源路径和输出路径的本地图片记录
- Return    : 异步写入结束后完成
- Note      : 去除可能包含位置信息的元数据，原始笔记和附件始终只读。
 ******************************************************************************/
export async function outputImage(entry) {
  const {source, asset, digest, metadata} = entry;
  const output = '.cache/public';
  const cache = '.cache/previews-v1/';
  mkdirSync(cache, {recursive: true});
  if (metadata) {
    await sharp(source, {animated: true}).autoOrient().toFile(output + asset.original);
  } else {
    copyFileSync(source, output + asset.original);
  }
  const sizes = [];
  if (asset.src !== asset.original) sizes.push([960, asset.src]);
  if (asset.srcset) sizes.push([1400, '/media/' + digest + '-1400.webp']);
  if (asset.thumb) sizes.push([144, asset.thumb]);
  for (const [width, dest] of sizes) {
    const file = cache + posix.basename(dest);
    if (!existsSync(file)) {
      await sharp(source).autoOrient().resize({width, withoutEnlargement: true})
        .webp({quality: width === 144 ? 77 : 90}).toFile(file);
    }
    copyFileSync(file, output + dest);
  }
}

/******************************************************************************
- brief     : 将受支持的 Mermaid 语法转成独立静态图，禁止脚本、外链资源和用户样式。
- param     : [in] code - 单个图表代码块
- Return    : 成功时返回图片地址与尺寸，失败返回 null 以显示可读源码
- Note      : 图表只通过图片元素引用。构建时移除渲染器自带的远程字体。
 ******************************************************************************/
export function renderDiagram(code) {
  if (code.length > 60000 || /(?:^|\n)\s*(?:click |style |classDef |linkStyle |%%\{)|[<>]\s*(?:script|iframe|style|foreignObject)\b/iu.test(code)) return null;
  let svg;
  try {
    svg = renderMermaidSVG(code, {font: 'system-ui', fg: '#17273d', bg: '#ffffff', accent: '#125da2'});
  } catch {
    return null;
  }
  svg = svg.replace(/@import[^;\n]*;?/giu, '');
  if (/(?:href|on\w+)\s*=|<\/?(?:script|a|iframe|foreignObject|image|use|object|embed)\b|url\((?!#)|javascript:|@import/iu.test(svg)) return null;
  const dimensions = svg.match(/<svg[^>]*?width="([\d.]+)" height="([\d.]+)"/u);
  if (!dimensions) return null;
  const src = '/media/' + fingerprint(svg) + '.svg';
  writeFileSync('.cache/public' + src, svg);
  return {src, width: Math.ceil(+dimensions[1]), height: Math.ceil(+dimensions[2])};
}
