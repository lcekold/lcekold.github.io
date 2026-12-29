import {getCollection} from 'astro:content';
import {readFileSync} from 'node:fs';

const counts = JSON.parse(readFileSync('.cache/counts.json', 'utf8'));
export const indexUrl = '/library.json?v=' + counts.indexVersion;

/******************************************************************************
- brief     : 按生成清单中的次序恢复精选和目录排序。
- param     : [in] a - 第一项
              [in] b - 第二项
- Return    : 负数表示前者排在前面，正数表示后者排在前面，零表示次序相同
- Note      : None
 ******************************************************************************/
function byOrder(a, b) {
  return a.order - b.order;
}

/******************************************************************************
- brief     : 仅向目录与导航返回公开笔记的元数据，沿用预处理阶段的排序。
- param     : None
- Return    : 按精选顺序和目录排列的笔记数组
- Note      : None
 ******************************************************************************/
export async function getNotes() {
  if (!counts.notes) return [];
  const notes = [];
  for (const entry of await getCollection('notes')) notes.push(entry.data);
  return notes.sort(byOrder);
}

/******************************************************************************
- brief     : 仅读取已通过发布检查的案例，没有材料时隐藏项目入口。
- param     : None
- Return    : 公开案例数组
- Note      : None
 ******************************************************************************/
export async function getProjects() {
  if (!counts.projects) return [];
  const projects = [];
  for (const entry of await getCollection('projects')) projects.push(entry.data);
  return projects;
}

/******************************************************************************
- brief     : 从本次构建缓存中读取单篇已过滤的文章及章节索引。
- param     : [in] slug - 构建器生成的文章标识
- Return    : 正文、目录及旧锚点信息
- Note      : 缓存缺失时停止构建，避免发布空白页。
 ******************************************************************************/
export function getArticle(slug) {
  return JSON.parse(readFileSync('.cache/content/' + slug + '.json', 'utf8'));
}

/******************************************************************************
- brief     : 优先推荐当前目录的文章，其次是同一学习路线和相同分类的笔记。
- param     : [in] note - 当前笔记
              [in] notes - 已排序的公开笔记
- Return    : 最多三篇不同的笔记
- Note      : None
 ******************************************************************************/
export function relatedNotes(note, notes) {
  const siblings = [], guided = [], other = [];
  for (const candidate of notes) {
    if (candidate.slug === note.slug) continue;
    if (candidate.directory === note.directory) siblings.push(candidate);
    else if (note.guide && candidate.guide?.url === note.guide.url) guided.push(candidate);
    else if (candidate.category === note.category) other.push(candidate);
  }
  return [...siblings, ...guided, ...other].slice(0, 3);
}
