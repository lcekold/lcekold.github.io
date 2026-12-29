/* 旧站的链接只有在首页出现 tid 时才需要查询路径表。 */
const query = new URLSearchParams(location.search);

/******************************************************************************
- brief     : 对已解码一次的旧路径做精确查找，保持原小节并替换浏览历史。
- param     : None
- Return    : 异步跳转，失败时显示站内查找入口
- Note      : 仅允许路径表内的静态笔记与个人页。页面不回显用户传入的文件名。
 ******************************************************************************/
async function openBookmark() {
  const warning = document.getElementById('bookmark-message');
  const tid = query.get('tid');
  try {
    if (!/^blog\//u.test(tid) || tid.includes('\uFFFD') || query.getAll('tid').length !== 1) {
      throw new Error();
    }
    const response = await fetch('/legacy.json');
    if (!response.ok) throw new Error();
    const table = await response.json();
    const url = Object.hasOwn(table, tid) ? table[tid] : '';
    if (!/^\/(?:notes\/[a-z0-9-]+|about)\/$/u.test(url)) throw new Error();
    location.replace(url + location.hash);
  } catch {
    warning.hidden = false;
    warning.focus();
  }
}
if (query.has('tid')) openBookmark();
