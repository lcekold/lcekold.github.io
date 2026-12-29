import './images.mjs';

const reader = document.querySelector('.reader');
const content = reader.querySelector('.reader-content');
const outline = reader.querySelector('.reader-toc');
const compactOutline = window.matchMedia('(max-width: 900px)');
const compactCode = window.matchMedia('(max-width: 740px)');
const sections = [];
let activeSection;
let frameId;

/******************************************************************************
- brief     : 从同一标签页的历史记录返回来源列表，保留滚动和筛选状态
- param     : [in] event - 返回链接的单击事件
- Return    : None
- Note      : 跳过当前文章内的小节跳转，无法核对上一页时保留原生链接
 ******************************************************************************/
function restoreList(event) {
    const navigation = window.navigation;
    if (!navigation?.currentEntry || event.defaultPrevented || event.button !== 0 ||
        event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

    const entries = navigation.entries();
    const here = location.href.split('#')[0];
    const destination = event.currentTarget.href.split('#')[0];
    for (let i = navigation.currentEntry.index - 1; i >= 0; i--) {
        const entry = entries[i];
        const previous = entry.url?.split('#')[0];
        if (previous === here) continue;
        if (previous === destination) {
            event.preventDefault();
            history.go(entry.index - navigation.currentEntry.index);
        }
        return;
    }
}

/******************************************************************************
- brief     : 使用同站的真实来源恢复搜索条件或所在列表
- param     : None
- Return    : None
- Note      : 外站访问与直接打开书签时沿用静态笔记库链接
 ******************************************************************************/
function setReturnLinks() {
    if (!document.referrer) return;
    const previous = new URL(document.referrer);
    if (previous.origin !== location.origin) return;

    const sources = { search: '搜索', notes: '笔记库', topics: '专题', about: '关于页' };
    const route = previous.pathname.split('/')[1];
    if (!Object.hasOwn(sources, route)) return;
    if (route === 'notes' && previous.pathname !== '/notes/' &&
        !previous.pathname.startsWith('/notes/browse/')) return;

    for (const link of reader.querySelectorAll('.reader-return')) {
        link.href = previous.href;
        link.textContent = '返回' + sources[route];
        link.addEventListener('click', restoreList);
    }
}

/******************************************************************************
- brief     : 将旧标题文本和旧渲染器生成的片段定位到新标题
- param     : None
- Return    : None
- Note      : 只接受正文内的已知锚点，编码错误或找不到章节时保留当前文章
 ******************************************************************************/
function locateSection() {
    if (location.hash.length < 2) return;
    let fragment;
    try {
        fragment = decodeURIComponent(location.hash.slice(1));
    } catch {
        return;
    }
    const direct = document.getElementById(fragment);
    if (!direct?.classList.contains('legacy-anchor') || !content.contains(direct)) return;
    /* 兼容锚点已经在对应的小节中，无需在每一页重复传送整份标题映射。 */
    const target = direct.closest('[id^="section-"]');
    if (!target || direct === target) return;

    history.replaceState(history.state, '', '#' + encodeURIComponent(target.id));
    target.scrollIntoView({ block: 'start' });
}

/******************************************************************************
- brief     : 只滚动目录自身，使当前小节完整可见
- param     : None
- Return    : None
- Note      : 键盘正在目录内移动时不抢占用户的滚动位置
 ******************************************************************************/
function revealCurrentLink() {
    if (!outline.open || !activeSection || outline.querySelector('nav:focus-within')) return;

    const list = outline.querySelector('nav');
    const view = list.getBoundingClientRect();
    const link = activeSection.link.getBoundingClientRect();
    if (link.top < view.top || link.bottom > view.bottom) {
        list.scrollTop += link.top - view.top - (view.height - link.height) / 2;
    }
}

/******************************************************************************
- brief     : 在按正文顺序排列的标题中定位已越过吸顶栏的最后一节
- param     : None
- Return    : None
- Note      : 每帧只查找一次，图片加载和代码换行后以当前布局为准
 ******************************************************************************/
function markSection() {
    frameId = undefined;
    if (!window.scrollY && !activeSection) return;
    const header = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
    const margin = parseFloat(getComputedStyle(sections[0].heading).scrollMarginTop) || 0;
    let start = 0;
    let end = sections.length;
    while (start < end) {
        const middle = Math.floor((start + end) / 2);
        if (sections[middle].heading.getBoundingClientRect().top <= header + margin + 3) {
            start = middle + 1;
        } else {
            end = middle;
        }
    }
    const next = sections[start - 1];
    if (activeSection === next) return;
    activeSection?.link.removeAttribute('aria-current');
    activeSection = next;
    next?.link.setAttribute('aria-current', 'location');
    outline.querySelector('.reader-current').textContent = next?.link.textContent ?? '';
    revealCurrentLink();
}

/******************************************************************************
- brief     : 合并同一帧内的滚动和排版变化通知
- param     : None
- Return    : None
- Note      : 只对有可定位标题的文章启用
 ******************************************************************************/
function scheduleSection() {
    if (frameId === undefined) frameId = requestAnimationFrame(markSection);
}

/******************************************************************************
- brief     : 按屏幕可用宽度决定目录初始状态
- param     : None
- Return    : None
- Note      : 只在首次加载和跨越断点时调整，保留用户的手动折叠选择
 ******************************************************************************/
function sizeOutline() {
    outline.open = !compactOutline.matches;
}

/******************************************************************************
- brief     : 在手机上选择小节、点击正文或按退出键时收起目录
- param     : [in] event - 文档上的单击、键盘或焦点事件
- Return    : None
- Note      : 选择小节时保留链接的原生跳转行为
 ******************************************************************************/
function dismissOutline(event) {
    if (!compactOutline.matches || !outline.open) return;
    if (event.type === 'keydown') {
        if (event.key === 'Escape') {
            outline.open = false;
            outline.querySelector('summary').focus({ preventScroll: true });
        }
        return;
    }
    if (!outline.contains(event.target) || (event.type === 'click' && event.target.closest('a'))) {
        outline.open = false;
    }
}

/******************************************************************************
- brief     : 匹配静态目录和正文实际存在的标题并启用当前位置提示
- param     : None
- Return    : None
- Note      : 没有目录的文章不注册窗口级滚动监听
 ******************************************************************************/
function enableOutline() {
    if (!outline) return;
    for (const link of outline.querySelectorAll('nav a')) {
        const heading = document.getElementById(decodeURIComponent(link.hash.slice(1)));
        if (heading && content.contains(heading)) sections.push({ link, heading });
    }
    if (!sections.length) return;

    outline.setAttribute('data-ready', '');
    sizeOutline();
    compactOutline.addEventListener('change', sizeOutline);
    outline.addEventListener('toggle', revealCurrentLink);
    document.addEventListener('click', dismissOutline);
    document.addEventListener('keydown', dismissOutline);
    document.addEventListener('focusin', dismissOutline);
    window.addEventListener('scroll', scheduleSection, { passive: true });
    window.addEventListener('resize', scheduleSection);
    new ResizeObserver(scheduleSection).observe(reader);
    scheduleSection();
}

/******************************************************************************
- brief     : 同步当前代码块的换行状态和可执行操作
- param     : [in] block - 带工具栏的代码块
- Return    : None
- Note      : 用户主动切换后保留该块的选择，其余代码块跟随屏幕宽度
 ******************************************************************************/
function labelWrap(block) {
    const wrapped = block.hasAttribute('data-wrap')
        ? block.dataset.wrap === 'true'
        : compactCode.matches;
    block.querySelector('.toggle-wrap').textContent = wrapped ? '关闭换行' : '开启换行';
}

/******************************************************************************
- brief     : 跨越手机宽度断点时更新每个换行按钮的名称
- param     : None
- Return    : None
- Note      : None
 ******************************************************************************/
function refreshWrapLabels() {
    for (const wrap of content.querySelectorAll('.toggle-wrap')) {
        labelWrap(wrap.closest('.code-block'));
    }
}

/******************************************************************************
- brief     : 复制结束后允许再次操作
- param     : [in] button - 当前代码块的复制按钮
- Return    : None
- Note      : None
 ******************************************************************************/
function resetCopy(button) {
    button.removeAttribute('aria-disabled');
    button.textContent = '复制代码';
}

/******************************************************************************
- brief     : 复制未附加行号和工具栏文字的代码，保留原始缩进
- param     : [in] button - 当前代码块的复制按钮
              [in] code   - 高亮后的代码节点
- Return    : 操作完成后兑现的 Promise，无返回值
- Note      : 剪贴板不可用或未授权时选中原文，交由用户手动复制
 ******************************************************************************/
async function copyCode(button, code) {
    if (button.hasAttribute('aria-disabled')) return;
    button.setAttribute('aria-disabled', 'true');
    try {
        await navigator.clipboard.writeText(code.textContent);
        button.textContent = '已复制';
    } catch {
        const selection = window.getSelection();
        selection?.selectAllChildren(code);
        button.textContent = '请手动复制';
    }
    window.setTimeout(resetCopy, 2100, button);
}

/******************************************************************************
- brief     : 执行所属代码块的换行或复制操作
- param     : [in] event - 工具按钮触发的单击事件
- Return    : None
- Note      : None
 ******************************************************************************/
function handleCodeAction(event) {
    const button = event.currentTarget;
    const block = button.closest('.code-block');
    const code = block.querySelector('pre code');
    if (button.classList.contains('copy-code')) {
        copyCode(button, code);
        return;
    }
    block.dataset.wrap = String(getComputedStyle(code).whiteSpace !== 'pre-wrap');
    labelWrap(block);
}

/******************************************************************************
- brief     : 为静态代码块启用独立工具按钮
- param     : None
- Return    : None
- Note      : 没有脚本时只显示语言和可选取的正文
 ******************************************************************************/
function enableCodeActions() {
    const buttons = content.querySelectorAll('.code-toolbar .copy-code');
    if (!buttons.length) return;
    for (const copy of buttons) {
        const block = copy.closest('.code-block');
        const pre = block.querySelector('pre');
        /* 通过伪元素显示行号，选中文本和复制代码时都不会包含行号。 */
        const lines = pre.textContent.replace(/\n$/, '').split('\n');
        if (lines.length > 1) {
            const numbers = [];
            for (let n = 1; n <= lines.length; n++) numbers.push(n);
            pre.dataset.numbers = numbers.join('\n');
        }
        const wrap = document.createElement('button');
        wrap.type = 'button';
        wrap.className = 'toggle-wrap';
        copy.before(wrap);
        copy.hidden = false;
        copy.setAttribute('aria-live', 'polite');
        copy.addEventListener('click', handleCodeAction);
        wrap.addEventListener('click', handleCodeAction);
        labelWrap(block);
    }
    compactCode.addEventListener('change', refreshWrapLabels);
}

setReturnLinks();
enableCodeActions();
enableOutline();
locateSection();
window.addEventListener('hashchange', locateSection);
