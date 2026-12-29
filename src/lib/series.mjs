import {topics} from '../data/site.mjs';

/******************************************************************************
- brief     : 按评审顺序组织专题，跳过草稿与待审笔记。
- param     : [in] notes - 已公开的笔记列表
- Return    : 含阅读顺序和文章元数据的非空专题列表
- Note      : 抓包教程待审时使用同专题的协议章节介绍报文。
 ******************************************************************************/
export function seriesFor(notes) {
  const records = new Map();
  let protocol;
  for (const note of notes) {
    records.set(note.slug, note);
    if (note.source.startsWith('blog/工控/EtherCAT/') && note.filename === '第2章 EtherCAT协议') protocol = note;
  }
  const result = [];
  for (const topic of topics) {
    const entries = [];
    for (const [index, slug] of topic.notes.entries()) {
      const fallback = slug === 'ethercat-wireshark' && !records.has(slug);
      const item = fallback ? protocol : records.get(slug);
      const step = fallback ? '报文' : topic.steps[index];
      if (item) entries.push({item, label: String(entries.length + 1).padStart(2, '0') + '　' + step});
    }
    if (!entries.length) continue;
    const summary = topic.slug === 'ethercat' && !records.has('ethercat-wireshark')
      ? '先看主站和从站怎样交换数据，再读懂协议和诊断记录，最后对照接线图分析单点断线。' : topic.summary;
    result.push({...topic, summary, entries, url: '/topics/' + topic.slug + '/'});
  }
  return result;
}
