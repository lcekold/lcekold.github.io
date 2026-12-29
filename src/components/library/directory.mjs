import {normalizeText} from './filter.mjs';

const picker = document.getElementById('picker');
const nav = document.getElementById('library-dirs');
const tree = document.getElementById('dir-tree');
const folders = Array.from(tree.querySelectorAll('details'));
const branches = Array.from(tree.querySelectorAll('li')).reverse();
const active = tree.querySelector('[aria-current]');
const toggle = document.getElementById('dir-toggle');
const search = document.getElementById('dir-search');
const input = document.getElementById('dir-input');
const empty = document.getElementById('dir-empty');
const blocks = document.querySelectorAll('[data-guide] details');
const key = document.querySelector('[data-guide]')?.dataset.foldKey;
const listing = document.querySelector('.listing');
let beforeSearch;
let followed;

/******************************************************************************
- brief     : 记录当前展开的目录，避免下次添加笔记后还原到错误的位置
- param     : None
- Return    : 以目录网址表示的展开项数组
- Note      : None
 ******************************************************************************/
function expandedPaths() {
    const paths = [];
    for (const folder of folders) {
        if (folder.open) paths.push(folder.previousElementSibling.pathname);
    }
    return paths;
}

/******************************************************************************
- brief     : 按稳定的目录地址恢复折叠状态
- param     : [in] paths - 展开的目录网址数组
- Return    : None
- Note      : None
 ******************************************************************************/
function restorePaths(paths) {
    for (const folder of folders) folder.open = paths.includes(folder.previousElementSibling.pathname);
}

/******************************************************************************
- brief     : 在目录自身的滚动区域中定位当前项，不移动整页
- param     : None
- Return    : None
- Note      : 移动端目录隐藏时等到展开后再定位
 ******************************************************************************/
function locateFolder() {
    if (!active || !tree.clientHeight || !active.getClientRects().length) return;
    const row = active.getBoundingClientRect();
    const bounds = tree.getBoundingClientRect();
    if (row.top < bounds.top || row.bottom > bounds.bottom) {
        tree.scrollTop += row.top - bounds.top - (bounds.height - row.height) / 2;
    }
}

/******************************************************************************
- brief     : 从叶子到根筛选目录名，保留匹配项的上级路径
- param     : None
- Return    : None
- Note      : 查找时临时展开上级，清空后恢复先前的目录树
 ******************************************************************************/
function filterTree() {
    const query = normalizeText(input.value.trim());
    if (query && !beforeSearch) beforeSearch = expandedPaths();
    let count = 0;
    for (const item of branches) {
        const link = item.firstElementChild;
        const child = link.nextElementSibling;
        const visibleChild = child?.querySelector('li:not([hidden])');
        /* 保留命中目录下的完整子树。自动展开通向命中项的路径，其余分支由读者按需展开。 */
        const matches = normalizeText(link.dataset.path).includes(query);
        item.hidden = !matches && !visibleChild;
        if (matches) count++;
        if (child && query) child.open = !matches && Boolean(visibleChild);
    }
    empty.hidden = count > 0 || !query;
    if (!query && beforeSearch) {
        restorePaths(beforeSearch);
        beforeSearch = undefined;
    }
    tree.scrollTop = 0;
}

/******************************************************************************
- brief     : 显示目录查找框并把输入焦点移入其中
- param     : None
- Return    : None
- Note      : None
 ******************************************************************************/
function openSearch() {
    toggle.hidden = true;
    toggle.setAttribute('aria-expanded', 'true');
    search.hidden = false;
    input.focus({preventScroll: true});
}

/******************************************************************************
- brief     : 退出目录查找，恢复完整目录及键盘焦点
- param     : None
- Return    : None
- Note      : None
 ******************************************************************************/
function closeSearch() {
    input.value = '';
    filterTree();
    search.hidden = true;
    toggle.hidden = false;
    toggle.setAttribute('aria-expanded', 'false');
    toggle.focus({preventScroll: true});
    locateFolder();
}

/******************************************************************************
- brief     : 响应手机目录开合，在当前目录过深时滚到对应条目
- param     : None
- Return    : None
- Note      : None
 ******************************************************************************/
function switchDirectory() {
    if (!picker.checked && !search.hidden) closeSearch();
    if (picker.checked) locateFolder();
}

/******************************************************************************
- brief     : 按 Escape 时优先关闭目录查找，再关闭手机上的目录面板
- param     : [in] event - 目录区域或切换控件的键盘事件
- Return    : None
- Note      : 保留输入法的候选词取消操作
 ******************************************************************************/
function dismiss(event) {
    if (event.key !== 'Escape' || event.isComposing) return;
    if (!search.hidden) closeSearch();
    else if (picker.checked) {
        picker.checked = false;
        picker.focus({preventScroll: true});
    } else return;
    event.preventDefault();
}

/******************************************************************************
- brief     : 在当前标签页内分别记住各目录的导读折叠偏好
- param     : None
- Return    : None
- Note      : 储存不可用时保持原生折叠行为
 ******************************************************************************/
function rememberGuide() {
    if (!key) return;
    const folded = [];
    for (const block of blocks) if (!block.open) folded.push(block.dataset.block);
    try { sessionStorage.setItem(key, JSON.stringify(folded)); } catch { /* 本页仍可展开。 */ }
}

/******************************************************************************
- brief     : 保存目录树、滚动位置和当前阅读入口，供从正文返回时恢复
- param     : [in] event - 打开列表链接或离开页面的事件
- Return    : None
- Note      : 部分浏览器在 pagehide 前就会移走焦点，键盘和触摸访问都在导航前记录
 ******************************************************************************/
function rememberDirectory(event) {
    if (event.type === 'click') {
        if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey ||
            event.altKey || event.shiftKey) return;
        const target = event.target.closest('a[href]');
        if (!target) return;
        followed = target;
    }
    const library = {
        checked: picker.checked, expanded: beforeSearch ?? expandedPaths(),
        y: scrollY, top: tree.scrollTop, query: search.hidden ? null : input.value,
    };
    const link = followed ?? document.activeElement;
    if (link?.matches('.listing a')) {
        library.position = Array.from(listing.querySelectorAll('a')).indexOf(link);
        library.href = link.href;
    }
    history.replaceState({...history.state, library}, '');
}

/******************************************************************************
- brief     : 整页从浏览器缓存恢复时，把键盘焦点还给原链接
- param     : [in] event - 浏览器显示页面的事件
- Return    : None
- Note      : 整页恢复时不会重新执行页面初始化。读者已聚焦其他控件时不干预。
 ******************************************************************************/
function returnToLink(event) {
    if (event.persisted && document.activeElement === document.body) {
        followed?.focus({preventScroll: true});
    }
    followed = undefined;
}

/******************************************************************************
- brief     : 重新进入笔记库时恢复目录和导读状态
- param     : [in] saved - 浏览历史记录中保存的目录视图
- Return    : None
- Note      : 整页滚动在标题筛选完成后恢复
 ******************************************************************************/
export function restoreDirectory(saved) {
    for (const block of blocks) block.addEventListener('toggle', rememberGuide);
    toggle.hidden = false;
    if (saved) {
        picker.checked = saved.checked;
        restorePaths(saved.expanded);
        if (saved.query != null) {
            openSearch();
            input.value = saved.query;
            filterTree();
        }
        tree.scrollTop = saved.top;
    } else locateFolder();
    picker.addEventListener('change', switchDirectory);
    picker.addEventListener('keydown', dismiss);
    nav.addEventListener('keydown', dismiss);
    toggle.addEventListener('click', openSearch);
    input.addEventListener('input', filterTree);
    document.getElementById('dir-close').addEventListener('click', closeSearch);
    listing.addEventListener('click', rememberDirectory);
    /* 读者折叠后立即刷新时，浏览器可能还没派发 toggle 事件。 */
    window.addEventListener('pagehide', rememberGuide);
    window.addEventListener('pagehide', rememberDirectory);
    window.addEventListener('pageshow', returnToLink);
}
