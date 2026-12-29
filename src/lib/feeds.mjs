import {writeFileSync} from 'node:fs';
import {origin, profile} from '../data/site.mjs';
import {seriesFor} from './series.mjs';

/******************************************************************************
- brief     : 将笔记标题或摘要写入 XML 文本节点，排除 XML 不支持的控制字符。
- param     : [in] value - 已确认为公开的纯文本
- Return    : 转义后的 XML 文本
- Note      : None
 ******************************************************************************/
function xml(value) {
  return value.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/gu, '')
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

/******************************************************************************
- brief     : 用同一份可见清单生成 RSS 和站点地图，缺少写作日期时省略时间信息。
- param     : [in] notes - 已公开笔记列表
              [in] projects - 已公开案例列表
- Return    : None
- Note      : 索引不使用工作区文件的修改时间，草稿不进入任何索引。
 ******************************************************************************/
export function publishIndexes(notes, projects) {
  const pages = new Set(['/', '/notes/', '/topics/', '/about/']);
  for (const topic of seriesFor(notes)) pages.add(topic.url);
  if (projects.length) pages.add('/projects/');
  const feed = ['<?xml version="1.0" encoding="UTF-8"?>', '<rss version="2.0"><channel>',
    '<title>朝花夕拾</title>', '<link>' + origin + '/</link>',
    '<description>' + xml(profile.intro) + '</description>', '<language>zh-CN</language>'];
  for (const item of [...notes, ...projects]) {
    pages.add(item.url);
    const link = xml(origin + item.url);
    feed.push('<item>', '<title>' + xml(item.title) + '</title>',
      '<link>' + link + '</link>', '<guid isPermaLink="true">' + link + '</guid>',
      '<description>' + xml(item.summary) + '</description>');
    if (item.date) feed.push('<pubDate>' + new Date(item.date).toUTCString() + '</pubDate>');
    feed.push('</item>');
  }
  feed.push('</channel></rss>');
  const sitemap = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'];
  for (const page of pages) sitemap.push('<url><loc>' + xml(origin + page) + '</loc></url>');
  sitemap.push('</urlset>');
  writeFileSync('.cache/public/rss.xml', feed.join('\n'));
  writeFileSync('.cache/public/sitemap.xml', sitemap.join('\n'));
  writeFileSync('.cache/public/robots.txt', 'User-agent: *\nAllow: /\nSitemap: ' + origin + '/sitemap.xml\n');
}
