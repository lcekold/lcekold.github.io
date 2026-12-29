import {matchNotes, matchQuestions, normalizeText} from './filter.mjs';
import {restoreDirectory} from './directory.mjs';

const library = document.querySelector('.library');
const browse = document.getElementById('browse-view');
const form = document.getElementById('filter-form');
const input = document.getElementById('note-filter');
const clear = document.getElementById('filter-clear');
const view = document.getElementById('filtered-view');
const status = document.getElementById('filter-status');
const results = document.getElementById('filter-results');
const answers = document.getElementById('matched-questions');
const answer = document.getElementById('matched-question');
const empty = document.getElementById('filter-empty');
const error = document.getElementById('filter-error');
const pages = document.getElementById('filter-pages');
const item = document.getElementById('library-item');
const jump = document.getElementById('page-jump');
const filterJump = document.getElementById('filter-jump');
const folderLinks = library.querySelectorAll('#library-dirs a, .crumbs a, #widen-search');
const folders = new Map();
for (const link of folderLinks) if (link.dataset.path) folders.set(link.dataset.path, link);
const pageSize = 12;
let indexRequest;
let timer;
let revision = 0;
let composing = false;

/******************************************************************************
- brief     : 为筛选、分页或切换目录生成可直接收藏的地址
- param     : [in] path - 笔记库页面路径
              [in] query - 当前关键词
              [in] page - 筛选结果页码
- Return    : 包含有效筛选条件的同源地址
- Note      : 保留 C++、井号和空格，常规分页仍使用原来的静态地址
 ******************************************************************************/
function filteredUrl(path, query, page = 1) {
    const url = new URL(path, location.origin);
    if (query) {
        url.searchParams.set('filter', query);
        if (page > 1) url.searchParams.set('p', String(page));
    }
    return url.href;
}

/******************************************************************************
- brief     : 填充原生跳页选择器，避免在每个静态页面重复输出所有选项
- param     : [out] field - 页面选择器
              [in] count - 总页数
              [in] current - 当前页码
- Return    : None
- Note      : None
 ******************************************************************************/
function populatePages(field, count, current) {
    field.replaceChildren();
    for (let n = 1; n <= count; n++) field.add(new Option('第 ' + n + ' 页', String(n)));
    field.value = String(current);
    field.hidden = false;
}

/******************************************************************************
- brief     : 从页首或页尾跳到所选的静态目录页
- param     : [in] event - 页码变化事件
- Return    : None
- Note      : 第一页和后续页使用构建时生成的对应目录地址
 ******************************************************************************/
function jumpToPage(event) {
    const selected = event.currentTarget.value;
    const {first, second} = jump.parentElement.dataset;
    const target = selected === '1' ? first : second.replace(/2\/$/u, selected + '/');
    event.currentTarget.value = jump.dataset.page;
    if (target !== location.pathname) location.assign(target);
}

/******************************************************************************
- brief     : 按当前筛选条件打开指定结果页
- param     : None
- Return    : None
- Note      : None
 ******************************************************************************/
function jumpToResult() {
    const page = Number(filterJump.value);
    const url = filteredUrl(location.pathname, input.value.trim(), page);
    if (url !== location.href) location.assign(url);
}

/******************************************************************************
- brief     : 首次输入时加载当前版本的标题索引
- param     : None
- Return    : 仅含公开笔记列表字段的数组
- Note      : 网络或索引异常时允许在当前页重试
 ******************************************************************************/
async function loadIndex() {
    const response = await fetch(library.dataset.index, {credentials: 'omit'});
    if (!response.ok) throw new Error('无法加载笔记库索引');
    const entries = await response.json();
    if (!Array.isArray(entries)) throw new Error('笔记库索引格式错误');
    return entries;
}

/******************************************************************************
- brief     : 标记标题或路径中最先匹配的关键词
- param     : [out] slot - 展示文本的节点
              [in] text - 真实标题或路径
              [in] terms - 分词后的查询文本
- Return    : None
- Note      : 所有笔记文本均作为纯文本插入
 ******************************************************************************/
function highlight(slot, text, terms) {
    const normalized = normalizeText(text);
    let start = text.length;
    let end = start;
    for (const term of terms) {
        const at = normalized.indexOf(term);
        if (at !== -1 && at < start) {
            start = at;
            end = at + term.length;
        }
    }
    if (start === text.length || normalized.length !== text.length) {
        slot.textContent = text;
        return;
    }
    const mark = document.createElement('mark');
    mark.textContent = text.slice(start, end);
    slot.replaceChildren(text.slice(0, start), mark, text.slice(end));
}

/******************************************************************************
- brief     : 使用普通列表模板展示标题筛选结果
- param     : [in] entry - 匹配的公开笔记
              [in] terms - 分词后的查询文本
- Return    : 含目录和笔记两个独立链接的文档片段
- Note      : 显示原始文件名的命中，限制结果仅指向站内正文
 ******************************************************************************/
function renderResult(entry, terms) {
    if (!/^\/notes\/[a-z\d-]+\/$/u.test(entry.url)) throw new Error('笔记地址无效');
    const row = item.content.cloneNode(true);
    row.querySelector('.note-row').href = entry.url;
    const folder = folders.get(entry.directory);
    const scope = library.dataset.scope;
    if (folder && entry.directory !== scope) {
        const path = entry.directory.slice(scope ? scope.length + 1 : 0).split('/').join(' / ');
        const link = row.querySelector('.row-folder');
        link.href = folder.href;
        link.hidden = false;
        highlight(link.querySelector('[data-path-label]'), path, terms);
    }
    const shown = normalizeText(entry.directory + ' ' + entry.title);
    for (const term of terms) {
        if (!shown.includes(term)) {
            const file = entry.filename ?? entry.title;
            const detail = normalizeText(file + '.md').includes(term) ? file + '.md' : entry.alias;
            if (detail) highlight(row.querySelector('[data-file]'), detail, terms);
            break;
        }
    }
    highlight(row.querySelector('[data-title]'), entry.title, terms);
    return row;
}

/******************************************************************************
- brief     : 在普通笔记结果前提供命中的工程问题入口
- param     : [in] questions - 匹配的提问及其章节地址
              [in] terms - 用于高亮的规范化关键词
- Return    : None
- Note      : 只允许访问与已知文章路径格式一致的本地小节
 ******************************************************************************/
function showAnswers(questions, terms) {
    const fragment = document.createDocumentFragment();
    for (const question of questions) {
        if (!/^\/notes\/[a-z\d-]+\/#.+$/u.test(question.url)) throw new Error('小节地址无效');
        const link = answer.content.firstElementChild.cloneNode(true);
        link.href = question.url;
        link.querySelector('[data-source]').textContent = question.source;
        highlight(link.querySelector('[data-prompt]'), question.label, terms);
        fragment.append(link);
    }
    answers.replaceChildren(fragment);
    answers.hidden = !questions.length;
}

/******************************************************************************
- brief     : 更新结果分页控件，前后页也可以通过真实链接打开
- param     : [in] query - 筛选关键词
              [in] page - 当前页码
              [in] count - 筛选结果总页数
- Return    : None
- Note      : None
 ******************************************************************************/
function showPages(query, page, count) {
    pages.hidden = count <= 1;
    if (pages.hidden) return;
    const prev = document.getElementById('filter-prev');
    const next = document.getElementById('filter-next');
    prev.hidden = page <= 1;
    next.hidden = page >= count;
    prev.href = filteredUrl(location.pathname, query, page - 1);
    next.href = filteredUrl(location.pathname, query, page + 1);
    document.getElementById('filter-position').textContent = '第 ' + page + ' / ' + count + ' 页';
    populatePages(filterJump, count, page);
}

/******************************************************************************
- brief     : 在当前目录及所有子目录中跨页筛选，空输入恢复静态笔记库
- param     : [in] requested - 希望打开的结果页码
- Return    : 完成渲染或处理可重试的错误后结束
- Note      : 过时的请求不能覆盖最近一次输入，目录切换时保留当前筛选词
 ******************************************************************************/
async function filterNotes(requested = 1) {
    const request = ++revision;
    const query = input.value.trim();
    clear.hidden = !input.value;
    browse.hidden = !!query;
    view.hidden = !query;
    error.hidden = empty.hidden = pages.hidden = answers.hidden = true;
    answers.replaceChildren();
    results.replaceChildren();
    for (const link of folderLinks) link.href = filteredUrl(link.pathname, query);
    if (!query) {
        if (new URL(location.href).searchParams.has('filter')) history.replaceState(history.state, '', location.pathname);
        return;
    }
    status.textContent = '正在筛选…';
    try {
        indexRequest ??= loadIndex();
        const entries = await indexRequest;
        if (request !== revision) return;
        const matches = matchNotes(entries, library.dataset.scope, query);
        const count = Math.max(1, Math.ceil(matches.length / pageSize));
        const page = Math.max(1, Math.min(Number.isSafeInteger(requested) ? requested : 1, count));
        const offset = (page - 1) * pageSize;
        const terms = normalizeText(query).split(/\s+/u);
        const questions = page === 1 ? matchQuestions(entries, library.dataset.scope, query) : [];
        const fragment = document.createDocumentFragment();
        for (const entry of matches.slice(offset, offset + pageSize)) fragment.append(renderResult(entry, terms));
        showAnswers(questions, terms);
        results.append(fragment);
        const counts = [];
        if (questions.length) counts.push(questions.length + ' 个问题');
        if (matches.length) counts.push(matches.length + ' 篇笔记');
        status.textContent = counts.length ? '找到 ' + counts.join('、') : '没有匹配的笔记';
        empty.hidden = !!counts.length;
        document.getElementById('filter-full').href = '/search/?q=' + encodeURIComponent(query);
        showPages(query, page, count);
        history.replaceState(history.state, '', filteredUrl(location.pathname, query, page));
    } catch {
        if (request !== revision) return;
        indexRequest = undefined;
        error.hidden = false;
        status.textContent = '暂时无法筛选';
    }
}

/******************************************************************************
- brief     : 中文输入开始时取消未完成的筛选
- param     : None
- Return    : None
- Note      : None
 ******************************************************************************/
function beginComposition() {
    composing = true;
    clearTimeout(timer);
    revision++;
}

/******************************************************************************
- brief     : 合并快速键入的多次变化，在中文选词完成后更新列表
- param     : [in] event - 输入或输入法结束事件
- Return    : None
- Note      : None
 ******************************************************************************/
function scheduleFilter(event) {
    if (event.type === 'compositionend') composing = false;
    if (composing || event.isComposing) return;
    revision++;
    clearTimeout(timer);
    timer = setTimeout(filterNotes, 75);
}

/******************************************************************************
- brief     : 清空条件并保留当前目录、原始页码与输入焦点
- param     : None
- Return    : None
- Note      : None
 ******************************************************************************/
function resetFilter() {
    clearTimeout(timer);
    input.value = '';
    filterNotes();
    input.focus();
}

/******************************************************************************
- brief     : 重试失败的标题索引请求
- param     : None
- Return    : None
- Note      : None
 ******************************************************************************/
function retryFilter() {
    filterNotes();
    input.focus();
}

/******************************************************************************
- brief     : 从筛选框用键盘进入结果或退出筛选
- param     : [in] event - 输入框键盘事件
- Return    : None
- Note      : 输入法候选词期间不拦截方向键或 Escape
 ******************************************************************************/
function filterKeys(event) {
    if (composing || event.isComposing) return;
    if (event.key === 'Escape' && input.value) {
        event.preventDefault();
        resetFilter();
    } else if (event.key === 'ArrowDown' && !view.hidden) {
        const first = answers.firstElementChild ?? results.querySelector('.note-row');
        if (!first) return;
        event.preventDefault();
        first.focus();
    }
}

/******************************************************************************
- brief     : 恢复筛选状态，在可见内容完成布局后恢复阅读位置和键盘焦点
- param     : None
- Return    : 页面交互准备完成后结束
- Note      : 关闭脚本时目录、全部路线和原始分页仍可浏览
 ******************************************************************************/
async function initialize() {
    const saved = history.state?.library;
    restoreDirectory(saved);
    if (jump) {
        for (const field of [jump, document.getElementById('footer-jump')]) {
            populatePages(field, Number(jump.dataset.count), Number(jump.dataset.page));
            field.addEventListener('change', jumpToPage);
        }
    }
    filterJump.addEventListener('change', jumpToResult);
    clear.addEventListener('click', resetFilter);
    document.getElementById('filter-reset').addEventListener('click', resetFilter);
    document.getElementById('filter-retry').addEventListener('click', retryFilter);
    input.addEventListener('compositionstart', beginComposition);
    input.addEventListener('compositionend', scheduleFilter);
    input.addEventListener('input', scheduleFilter);
    input.addEventListener('keydown', filterKeys);
    form.hidden = false;
    document.getElementById('filter-loading').hidden = true;
    const params = new URL(location.href).searchParams;
    input.value = (params.get('filter') ?? '').slice(0, input.maxLength);
    if (input.value) await filterNotes(Number(params.get('p')) || 1);
    if (!saved) return;
    scrollTo({top: saved.y, behavior: 'instant'});
    /* 同一小节可能同时出现在路线和问题中。列表变化或读者已开始输入时不移动焦点。 */
    if (saved.href && document.activeElement === document.body) {
        const link = library.querySelectorAll('.listing a')[saved.position];
        if (link?.href === saved.href) link.focus({preventScroll: true});
    }
}

initialize();
