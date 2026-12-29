import {browseUrl} from '../components/library/catalog.mjs';

/******************************************************************************
- brief     : 用公开笔记和渲染后的真实小节生成阅读链接
- param     : [in] link - 导读标签、相对文件名与可选的小节标题
              [in] directory - 导读所属目录
              [in] articles - 按路径索引的公开笔记
              [in] headings - 按笔记标识索引的渲染后章节
- Return    : 链接对象，文件缺失或小节存在歧义时返回空值
- Note      : 只匹配当前目录内的精确路径，不在其他文件中猜测同名章节
 ******************************************************************************/
function resolveLink([label, file, section], directory, articles, headings) {
  const article = articles.get(directory + '/' + file);
  if (!article) return null;
  if (!section) return {label, url: article.url};
  let id;
  for (const heading of headings.get(article.slug) ?? []) {
    if (heading.text !== section) continue;
    if (id) return null;
    id = heading.id;
  }
  return id ? {label, url: article.url + '#' + encodeURIComponent(id)} : null;
}

/******************************************************************************
- brief     : 根据本次收录结果生成完整可用的学习路线和工程问题
- param     : [in] plans - 作者选定的路线和问题
              [in] notes - 公开的普通笔记
              [in] headings - 本次构建生成的章节表
- Return    : 含目录入口、路线与小节直达链接的数组
- Note      : 中间步骤丢失时隐藏该路线，避免跳过前置知识。每个工程问题都须定位到小节。
 ******************************************************************************/
export function buildGuides(plans, notes, headings) {
  const articles = new Map();
  for (const note of notes) articles.set(note.directory + '/' + note.filename, note);
  const guides = [];
  for (const {directory, title, icon, routes, questions} of plans) {
    const guide = {directory, title, icon, url: browseUrl(directory), routes: [], questions: []};
    for (const [label, links] of routes) {
      const steps = [];
      for (const link of links) {
        const step = resolveLink(link, directory, articles, headings);
        if (!step) break;
        steps.push(step);
      }
      if (steps.length >= 2 && steps.length === links.length) guide.routes.push({label, steps});
    }
    if (!guide.routes.length) continue;
    for (const link of questions) {
      if (!link[2]) continue;
      const question = resolveLink(link, directory, articles, headings);
      if (question) guide.questions.push(question);
    }
    guides.push(guide);
  }
  return guides;
}

/******************************************************************************
- brief     : 找到当前笔记所在目录或最近上级目录的学习路线
- param     : [in] directory - 文章目录
              [in] guides - 本次构建的有效导读
- Return    : 可供文章页使用的轻量入口，没有导读时返回空值
- Note      : 按完整目录分段匹配，避免将 C++ 误分入 C
 ******************************************************************************/
export function guideFor(directory, guides) {
  let match;
  for (const guide of guides) {
    if (directory !== guide.directory && !directory.startsWith(guide.directory + '/')) continue;
    if (!match || match.directory.length < guide.directory.length) match = guide;
  }
  if (match) return {title: match.title, url: match.url};
}
