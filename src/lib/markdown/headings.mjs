const reserved = new Set([
    'main', 'content', 'header', 'footer', 'search', 'top', '__proto__', 'constructor',
    'prototype', 'location', 'document', 'window', 'name', 'forms', 'attributes', 'submit',
]);
const headingTags = 'h1,h2,h3,h4,h5,h6';

/******************************************************************************
- brief     : 查找可用作文章标题的唯一一级标题
- param     : [in] body - 已清洗的正文节点
- Return    : 唯一非空的一级标题节点，否则返回 undefined
- Note      : 只核对顶层标题，忽略引用和代码示例中的嵌套节点
 ******************************************************************************/
export function primaryHeading(body) {
    let candidate;
    for (const element of body.children) {
        if (element.localName !== 'h1') continue;
        if (candidate) return undefined;
        candidate = element;
    }
    return candidate?.textContent.trim() ? candidate : undefined;
}

/******************************************************************************
- brief     : 按旧版 editor.md 的标题规则还原历史片段
- param     : [in] level - 原标题级别，1 至 6
              [in] text  - 去除首尾空白的标题文字
- Return    : 带 h 和原级别的旧标题 id
- Note      : 旧版仅对纯汉字使用去掉百分号的 Unicode 转义
 ******************************************************************************/
function previousId(level, text) {
    let slug = '';
    if (/^[\u4e00-\u9fa5]+$/.test(text)) {
        for (const letter of text) {
            slug += 'u' + letter.charCodeAt(0).toString(16).toUpperCase();
        }
    } else {
        slug = text.toLowerCase().replace(/[^\w]+/g, '-');
    }
    return 'h' + level + '-' + slug;
}

/******************************************************************************
- brief     : 在原位置添加旧书签，保留同名片段首次出现的位置
- param     : [in,out] aliases - 旧片段到新 id 的映射
              [in,out] anchor - 当前标题或书签的定位节点
              [in] name - 原始片段名
              [in] id - 规范片段名
- Return    : 无返回值
- Note      : 旧页面和浏览器占用的名称不得作为正文 id 输出
 ******************************************************************************/
function addAlias(aliases, anchor, name, id) {
    if (!name || aliases.has(name) || reserved.has(name.toLowerCase()) || /^(reader|section)-/i.test(name)) {
        return;
    }
    aliases.set(name, id);
    const marker = anchor.ownerDocument.createElement('span');
    marker.className = 'legacy-anchor';
    marker.id = name;
    anchor.append(marker);
}

/******************************************************************************
- brief     : 创建用于历史片段定位的空容器
- param     : [in] document - 文章所属文档
- Return    : 对读屏器隐藏的空定位节点
- Note      : None
 ******************************************************************************/
function createMarker(document) {
    const marker = document.createElement('span');
    marker.className = 'legacy-anchor';
    marker.setAttribute('aria-hidden', 'true');
    return marker;
}

/******************************************************************************
- brief     : 为正文分配可读且无重复的锚点，并生成文章目录与旧书签映射
- param     : [in,out] body - 当前文章清洗后的正文节点
- Return    : headings 为显示顺序的标题列表，aliases 从旧片段指向新 id
- Note      : 1. 页面模板已显示主标题，正文开头唯一的一级标题只保留定位点
              2. 旧片段重名时保留首次定义，新片段用独立前缀防止冲突
 ******************************************************************************/
export function buildHeadings(body) {
    const document = body.ownerDocument;
    const headings = [];
    const aliases = new Map();
    const used = new Set();
    const levels = [];
    const title = primaryHeading(body);
    const first = body.firstElementChild;

    /* 只提取显式书签，不信任原文 id。标题内的书签随所在标题一起迁移。 */
    const bookmarks = new Map();
    for (const link of body.querySelectorAll('a[id],a[name]')) {
        const section = link.closest(headingTags);
        const names = [link.id, link.getAttribute('name')];
        link.removeAttribute('id');
        link.removeAttribute('name');
        const anchor = createMarker(document);
        const id = 'section-bookmark-' + (used.size + 1);
        for (const name of names) {
            if (!name || !/^[\p{L}\p{N}_][\p{L}\p{N}_.:-]{0,159}$/u.test(name)) continue;
            if (section) {
                if (!bookmarks.has(section)) bookmarks.set(section, new Set());
                bookmarks.get(section).add(name);
            } else {
                addAlias(aliases, anchor, name, id);
            }
        }
        if (anchor.childElementCount) {
            used.add(id);
            anchor.id = id;
            link.before(anchor);
        }
    }

    for (const element of body.querySelectorAll(headingTags)) {
        const text = element.textContent.trim();
        if (!text) {
            const paragraph = document.createElement('p');
            paragraph.append(...element.childNodes);
            if (paragraph.childElementCount) element.replaceWith(paragraph);
            else element.remove();
            continue;
        }

        const original = Number(element.localName.slice(1));
        const slug = text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}_]+/gu, '-')
            .replace(/^-|-$/g, '');
        const base = 'section-' + (slug || 'heading');
        let id = base;
        let count = 1;
        while (used.has(id)) id = base + '-' + ++count;
        used.add(id);

        const targets = [text, previousId(original, text), ...(bookmarks.get(element) ?? [])];
        const anchor = createMarker(document);
        for (const alias of targets) {
            addAlias(aliases, anchor, alias, id);
        }
        if (element === first && title === first && !element.querySelector('img, a[href]')) {
            anchor.id = id;
            element.replaceWith(anchor);
            continue;
        }

        /* 原稿跨级时按最近的上级标题确定层级，避免目录和读屏顺序跳级。 */
        while (levels.length && levels.at(-1) >= original) levels.pop();
        const depth = Math.min(levels.length + 2, 6);
        levels.push(original);
        headings.push({ depth, text, id });
        const heading = document.createElement('h' + depth);
        heading.id = id;
        const link = document.createElement('a');
        link.className = 'heading-anchor';
        link.setAttribute('data-pagefind-ignore', '');
        link.setAttribute('href', '#' + id);
        link.setAttribute('aria-label', '链接到本节 · ' + text);
        link.textContent = '#';
        heading.append(anchor, ...element.childNodes, link);
        element.replaceWith(heading);
    }
    return { headings, aliases: Object.fromEntries(aliases) };
}
