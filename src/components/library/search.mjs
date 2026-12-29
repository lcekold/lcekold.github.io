const PAGE_SIZE = 10;
const INPUT_DELAY_MS = 45;
const recent = new Map();
const input = document.getElementById('search-input');
const clear = document.getElementById('search-clear');
const status = document.getElementById('search-status');
const results = document.getElementById('search-results');
const recommended = document.getElementById('suggested-notes');
const empty = document.getElementById('search-empty');
const error = document.getElementById('search-error');
const item = document.getElementById('search-item');
const pages = document.getElementById('search-pages');
const prev = document.getElementById('search-prev');
const next = document.getElementById('search-next');

let composing = false;
let timer;
let revision = 0;
let attempt = 0;
let failedPage = 1;

/******************************************************************************
- brief     : 将当前关键词和页码写成可复制的查询地址
- param     : [in] query - 去除首尾空白的搜索词
              [in] page  - 页码，从 1 开始
- Return    : 站内搜索地址，空查询和第一页不附加相应参数
- Note      : URLSearchParams 保留用户输入的加号和井号
 ******************************************************************************/
function searchUrl(query, page) {
    const url = new URL('/search/', location.origin);
    if (query) url.searchParams.set('q', query);
    if (page > 1) url.searchParams.set('page', String(page));
    return url.href;
}

/******************************************************************************
- brief     : 将标题中第一个与关键词相同的片段标为命中
- param     : [in]  title - 文章标题
              [in]  query - 非空搜索词
              [out] slot  - 当前结果的空标题区域
- Return    : None
- Note      : 对英文名称不区分大小写，显示原文的拼写
 ******************************************************************************/
function renderTitle(title, query, slot) {
    const at = title.toLowerCase().indexOf(query.toLowerCase());
    if (at === -1) {
        slot.textContent = title;
        return;
    }
    const mark = document.createElement('mark');
    mark.textContent = title.slice(at, at + query.length);
    slot.append(title.slice(0, at), mark, title.slice(at + query.length));
}

/******************************************************************************
- brief     : 按 Pagefind 的命中标志构造可读摘要
- param     : [in]  excerpt - 索引返回的片段
              [out] slot    - 当前结果的空摘要区域
- Return    : None
- Note      : 仅重建 mark 元素，其余内容按文本显示，避免把笔记代码作为 HTML 执行
 ******************************************************************************/
function renderExcerpt(excerpt, slot) {
    let target = slot;
    for (const part of excerpt.split(/(<\/?mark>)/)) {
        if (part === '<mark>') {
            target = document.createElement('mark');
            slot.append(target);
        } else if (part === '</mark>') {
            target = slot;
        } else if (part) {
            target.append(part.replaceAll('&lt;', '<').replaceAll('&gt;', '>')
                .replaceAll('&quot;', '"').replaceAll('&#39;', "'").replaceAll('&amp;', '&'));
        }
    }
}

/******************************************************************************
- brief     : 解析命中项的站内地址并填充标题、目录和原文摘要
- param     : [in] hit   - Pagefind 返回的单篇笔记元数据及匹配片段
              [in] query - 非空搜索词
- Return    : 一条完整笔记链接，地址跨站时抛出异常
- Note      : 正文中出现的 HTML 不直接进入网页结构
 ******************************************************************************/
function renderHit(hit, query) {
    const url = new URL(hit.url, location.origin);
    if (url.origin !== location.origin) throw new Error('索引条目不属于本站');
    const row = item.content.firstElementChild.cloneNode(true);
    row.href = url.href;
    row.querySelector('[data-directory]').textContent = (hit.meta.directory || '').split('/').join(' / ');
    renderTitle(hit.meta.title || url.pathname, query, row.querySelector('[data-title]'));
    const summary = row.querySelector('[data-summary]');
    if (hit.excerpt) renderExcerpt(hit.excerpt, summary);
    else summary.textContent = hit.meta.summary || '';
    return row;
}

/******************************************************************************
- brief     : 按当前标签页的查询和分页复用结果，避免反复解析长文片段。
- param     : [in] query - 输入的关键词
              [in] requestedPage - 从 1 起的结果页
              [in] request - 本次请求序号
- Return    : 命中总数、实际页码和本页摘要，已过期的请求不返回内容
- Note      : 仅保留最近八页的必要字段，不缓存完整正文或写入本地存储。
 ******************************************************************************/
async function loadResults(query, requestedPage, request) {
    const key = JSON.stringify([query, requestedPage]);
    if (recent.has(key)) return recent.get(key);
    const modulePath = '/pagefind/pagefind.js' + (attempt ? '?retry=' + attempt : '');
    const pagefind = await import(/* @vite-ignore */ modulePath);
    if (request !== revision) return;

    /* 中文索引会把未知的长英文串截成单字母前缀，精确匹配可避免无关代码命中。 */
    const word = /^[a-z_][a-z0-9_]{3,}$/i.test(query) || /^[\p{Script=Han}]{4,}$/u.test(query)
        || /^[^"\s]*[+#][^"\s]*$/u.test(query);
    const matches = await pagefind.search(word ? '"' + query + '"' : query);
    if (request !== revision) return;
    const total = matches.results.length;
    const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
    const page = Math.min(requestedPage, pageCount);
    const offset = (page - 1) * PAGE_SIZE;
    const fragments = [];
    for (const hit of matches.results.slice(offset, offset + PAGE_SIZE)) fragments.push(hit.data());
    const hits = [];
    for (const {url,meta,excerpt} of await Promise.all(fragments)) hits.push({url,meta,excerpt});
    const result = {total, pageCount, page, hits};
    if (recent.size >= 8) recent.delete(recent.keys().next().value);
    recent.set(key, result);
    return result;
}

/******************************************************************************
- brief     : 按需载入中文搜索索引并展示当前页的命中片段
- param     : [in] requestedPage - 目标页码，从 1 开始
              [in] restoreY      - 返回搜索页时的滚动位置，单位 CSS px
- Return    : Promise 完成时已展示结果、加载失败提示或放弃过期请求
- Note      : 1. 仅为可见页下载正文片段，输入改变后过期响应不更新页面
              2. 搜索失败时保留关键词和重试入口，空关键词显示推荐笔记
 ******************************************************************************/
async function search(requestedPage = 1, restoreY = 0) {
    clearTimeout(timer);
    const request = ++revision;
    const query = input.value.trim();
    clear.hidden = !input.value;
    recommended.hidden = Boolean(query);
    empty.hidden = error.hidden = pages.hidden = true;
    results.replaceChildren();
    history.replaceState({ ...history.state, searchY: 0 }, '', searchUrl(query, requestedPage));
    if (!query) {
        status.textContent = '常用笔记';
        return;
    }

    status.textContent = '正在搜索…';
    try {
        const result = await loadResults(query, requestedPage, request);
        if (revision !== request || !result) return;
        const {total, pageCount, page, hits} = result;
        if (page !== requestedPage) history.replaceState(history.state, '', searchUrl(query, page));
        if (total === 0) {
            status.textContent = '没有找到匹配的笔记';
            empty.hidden = false;
            return;
        }

        const content = document.createDocumentFragment();
        for (const hit of hits) content.append(renderHit(hit, query));
        results.replaceChildren(content);
        status.textContent = '找到 ' + total + ' 篇相关笔记';
        if (pageCount > 1) {
            prev.removeAttribute('href');
            next.removeAttribute('href');
            if (page > 1) prev.href = searchUrl(query, page - 1);
            if (page < pageCount) next.href = searchUrl(query, page + 1);
            document.getElementById('search-page-number').textContent = '第 ' + page + ' / ' + pageCount + ' 页';
            pages.hidden = false;
        }
        if (restoreY > 0) scrollTo({ top: restoreY, behavior: 'instant' });
    } catch {
        if (revision !== request) return;
        failedPage = requestedPage;
        status.textContent = '搜索未完成';
        error.hidden = false;
    }
}

/******************************************************************************
- brief     : 在中文输入法组词期间取消待执行的查询
- param     : None
- Return    : None
- Note      : 令已在途的请求失效，避免覆盖候选输入状态
 ******************************************************************************/
function beginComposition() {
    composing = true;
    revision++;
    clearTimeout(timer);
}

/******************************************************************************
- brief     : 合并连续输入，待关键词稳定后搜索第一页
- param     : [in] event - 关键词输入或输入法提交事件
- Return    : None
- Note      : 组词时不重绘结果，输入框保留焦点
 ******************************************************************************/
function queueSearch(event) {
    if (event.type === 'compositionend') composing = false;
    if (composing || event.isComposing) return;
    revision++;
    clearTimeout(timer);
    clear.hidden = !input.value;
    timer = window.setTimeout(search, INPUT_DELAY_MS);
}

/******************************************************************************
- brief     : 用户提交表单时立即执行搜索并保持当前页面
- param     : [in] event - 原生搜索表单提交事件
- Return    : None
- Note      : None
 ******************************************************************************/
function submitSearch(event) {
    event.preventDefault();
    if (!composing) search();
}

/******************************************************************************
- brief     : 清空关键字并将焦点交还搜索输入框
- param     : [in] event - 清空按钮点击或搜索框按键事件
- Return    : None
- Note      : 输入法使用 Esc 取消候选时保留已有文字
 ******************************************************************************/
function resetSearch(event) {
    if (composing || event.isComposing) return;
    if (event.type === 'keydown' && event.key !== 'Escape') return;
    input.value = '';
    search();
    input.focus();
}

/******************************************************************************
- brief     : 用方向键在搜索框和当前页的笔记链接间移动焦点
- param     : [in] event - 搜索框或笔记列表中的键盘事件
- Return    : None
- Note      : 保留输入法选词、组合键、Tab 顺序和链接原生的回车操作
 ******************************************************************************/
function navigateNotes(event) {
    if (composing || event.isComposing || event.defaultPrevented || event.altKey ||
        event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;

    const current = event.target;
    let target;
    if (current === input) {
        if (event.key !== 'ArrowDown' || input.selectionStart !== input.selectionEnd) return;
        /* 输入防抖期间旧结果还在屏幕上，不能把焦点移到即将被替换的链接。 */
        const query = new URL(location.href).searchParams.get('q') || '';
        if (input.value.trim() !== query) return;
        target = (recommended.hidden ? results : recommended).firstElementChild;
    } else if (current.matches('a.note-row')) {
        target = event.key === 'ArrowDown' ? current.nextElementSibling : current.previousElementSibling || input;
    }
    if (!target) return;
    event.preventDefault();
    target.focus();
}

/******************************************************************************
- brief     : 更换索引入口请求地址，重试最近一次失败的查询
- param     : None
- Return    : None
- Note      : 避免浏览器复用之前导入失败的模块
 ******************************************************************************/
function retrySearch() {
    attempt++;
    search(failedPage);
    input.focus();
}

/******************************************************************************
- brief     : 在离开搜索页时记录阅读位置
- param     : None
- Return    : None
- Note      : 搜索结果从索引异步加载，页面重建后再恢复滚动
 ******************************************************************************/
function rememberPosition() {
    history.replaceState({ ...history.state, searchY: scrollY }, '');
}

input.addEventListener('compositionstart', beginComposition);
input.addEventListener('compositionend', queueSearch);
input.addEventListener('input', queueSearch);
input.addEventListener('keydown', resetSearch);
input.addEventListener('keydown', navigateNotes);
recommended.addEventListener('keydown', navigateNotes);
results.addEventListener('keydown', navigateNotes);
clear.addEventListener('click', resetSearch);
document.getElementById('search-reset').addEventListener('click', resetSearch);
document.getElementById('search-retry').addEventListener('click', retrySearch);
document.getElementById('search-form').addEventListener('submit', submitSearch);
window.addEventListener('pagehide', rememberPosition);

const params = new URLSearchParams(location.search);
const page = Number(params.get('page'));
input.value = (params.get('q') || '').slice(0, input.maxLength);
document.getElementById('search-tools').hidden = false;
if (!input.value && !history.state?.searchY) input.focus({ preventScroll: true });
search(Number.isSafeInteger(page) && page > 0 ? page : 1, history.state?.searchY);
