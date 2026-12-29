import hljs from 'highlight.js';
import katex from 'katex';
import { parseHTML } from 'linkedom';
import MarkdownIt from 'markdown-it';
import texmath from 'markdown-it-texmath';
import sanitize from 'sanitize-html';
import { buildHeadings, primaryHeading } from './headings.mjs';

const markdown = new MarkdownIt({ html: true, linkify: true });
markdown.linkify.set({ fuzzyEmail: false, fuzzyLink: false });
markdown.use(texmath, { engine: katex, delimiters: 'dollars' });
for (const rule of ['math_inline', 'math_inline_double', 'math_block', 'math_block_eqno']) {
    markdown.renderer.rules[rule] = mathPlaceholder;
}

const tableAlign = { 'text-align': [/^(left|center|right)$/] };
const safeMarkup = {
    allowedTags: [
        'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'a', 'img', 'figure', 'figcaption',
        'span', 'div', 'strong', 'em', 'b', 'i', 's', 'del', 'ins', 'mark', 'u', 'small',
        'abbr', 'sup', 'sub', 'kbd', 'samp', 'var', 'br', 'hr', 'pre', 'code', 'blockquote',
        'ol', 'ul', 'li', 'dl', 'dt', 'dd', 'details', 'summary', 'table', 'caption',
        'colgroup', 'col', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td',
    ],
    nonTextTags: [
        'script', 'style', 'textarea', 'option', 'iframe', 'template', 'noscript',
        'object', 'svg', 'math', 'title', 'xmp', 'noembed',
    ],
    allowedAttributes: {
        a: ['href', 'title', 'id', 'name'],
        img: ['src', 'alt', 'title'],
        ol: ['start'],
        li: ['value'],
        details: ['open'],
        th: ['colspan', 'rowspan', 'style', 'scope'],
        td: ['colspan', 'rowspan', 'style'],
        code: ['class', 'data-math'],
    },
    allowedClasses: { code: [/^language-[\w#+.-]+$/] },
    allowedStyles: { th: tableAlign, td: tableAlign },
    allowedSchemes: ['http', 'https', 'mailto', 'tel'],
    allowedSchemesByTag: { img: ['http', 'https'] },
    allowProtocolRelative: false,
};

/******************************************************************************
- brief     : 暂存公式原文，等清洗完作者提供的 HTML 后再交给 KaTeX
- param     : [in] tokens - 当前 Markdown 令牌序列
              [in] index  - 公式令牌的下标，从 0 开始
- Return    : 转义后的公式占位元素及可选的公式编号
- Note      : 避免为公式排版向普通 HTML 开放任意样式和 SVG
 ******************************************************************************/
function mathPlaceholder(tokens, index) {
    const token = tokens[index];
    const mode = token.type === 'math_inline' ? 'inline' : 'display';
    const code = '<code data-math="' + mode + '">' + markdown.utils.escapeHtml(token.content) + '</code>';
    if (token.type === 'math_block_eqno') {
        return '<div>' + code + ' (' + markdown.utils.escapeHtml(token.info) + ')</div>';
    }
    return code;
}

/******************************************************************************
- brief     : 将 Markdown 解析为白名单允许的静态 HTML 文档
- param     : [in] source - 已剥离元数据的 Markdown 字符串
- Return    : 本篇笔记独立的正文节点
- Note      : 先清洗后解析，文档仅供构建时读写，不加载外部资源
 ******************************************************************************/
function parseBody(source) {
    const html = sanitize(markdown.render(source), safeMarkup);
    const { document } = parseHTML('<!doctype html><html><head></head><body>' + html + '</body></html>');
    return document.body;
}

/******************************************************************************
- brief     : 序列化正文，保留标题、图片说明和查询参数中的字面实体
- param     : [in,out] body - 已完成所有替换操作的正文节点
- Return    : 可嵌入文章页面的 HTML 片段
- Note      : linkedom 会转义属性引号，手动补足其余实体。此步骤只能在输出前执行一次
 ******************************************************************************/
function serializeBody(body) {
    for (const element of body.querySelectorAll('*')) {
        for (const attribute of element.attributes) {
            if (!/[&<>]/.test(attribute.value)) continue;
            attribute.value = attribute.value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
        }
    }
    return body.innerHTML;
}

/******************************************************************************
- brief     : 从正文提取标题候选和用于笔记列表的纯文本摘要
- param     : [in] body - 已剥离元数据的 Markdown 字符串
- Return    : title 仅取唯一非空的顶层一级标题，summary 缺失时为空串
- Note      : 跳过示例代码、公式和图片，避免把它们的源码放进摘要
 ******************************************************************************/
export function analyzeMarkdown(body) {
    const root = parseBody(body);
    const heading = primaryHeading(root);
    const title = heading?.textContent.trim();
    if (!root.querySelector('img, table, pre, code[data-math], a[href]')) {
        if (heading && heading === root.firstElementChild) heading.remove();
        if (!root.textContent.trim()) return { title, summary: '', empty: true };
    }
    for (const node of root.querySelectorAll('pre,code[data-math],table,figure,h1,h2,h3,h4,h5,h6')) {
        node.remove();
    }
    for (const element of root.querySelectorAll('p,li,div')) {
        const text = element.textContent.replace(/https?:\/\/\S+/gi, '').replace(/\s+/g, ' ').trim();
        if (!text) continue;
        const letters = Array.from(text);
        const summary = letters.length > 100 ? letters.slice(0, 99).join('') + '…' : text;
        return { title, summary };
    }
    return { title, summary: '' };
}

/******************************************************************************
- brief     : 对构建器返回的地址再做协议检查，避免解码后意外产生可执行链接
- param     : [in] url   - 构建器解析后的字符串或空值
              [in] image - 为真时仅允许站内图片及 HTTP 资源
- Return    : 站内地址或允许的外部地址返回真，空值与非法协议返回假
- Note      : 来源文件和目录边界由上层资源解析器检查
 ******************************************************************************/
function allowedUrl(url, image) {
    if (typeof url !== 'string' || !url || /[\u0000-\u001f\\]/.test(url)) return false;
    const value = url.trim();
    if (!value || value.startsWith('//')) return false;
    if (!/^[a-z][\w+.-]*:/i.test(value)) return true;
    return /^https?:\/\//i.test(value) || (!image && /^(mailto|tel):/i.test(value));
}

/******************************************************************************
- brief     : 统一设置文章图片和图表的预览尺寸与原图地址
- param     : [in,out] image - 当前图片节点
              [in] asset - 解析器提供的资源，宽高单位为像素，不可用时为 null
- Return    : 成功写入图片地址返回真，图片不可用时返回假
- Note      : 作者提供的原 HTML 不得覆盖构建器选择的资源
 ******************************************************************************/
function setImage(image, asset) {
    if (!allowedUrl(asset?.src, true)) return false;
    image.setAttribute('src', asset.src);
    image.setAttribute('data-original', allowedUrl(asset.original, true) ? asset.original : asset.src);
    image.setAttribute('loading', 'lazy');
    image.setAttribute('decoding', 'async');
    if (/^https?:/i.test(asset.src)) image.setAttribute('referrerpolicy', 'no-referrer');
    if (asset.width > 0 && asset.height > 0) {
        image.setAttribute('width', String(asset.width));
        image.setAttribute('height', String(asset.height));
    }
    if (asset.srcset) {
        image.setAttribute('srcset', asset.srcset);
        image.setAttribute('sizes', '(max-width: 760px) 100vw, 760px');
    }
    return true;
}

/******************************************************************************
- brief     : 优先加载位于正文开头、无需展开即可看到的本地配图
- param     : [in,out] body - 已完成资源替换的正文节点
- Return    : 无返回值
- Note      : 跳过主标题定位点。长段落、表格和代码后面的图片仍延迟加载
 ******************************************************************************/
function prioritizeLeadImage(body) {
    let blocks = 0;
    let length = 0;
    for (const block of body.children) {
        if (block.classList.contains('legacy-anchor')) continue;
        length += block.textContent.trim().length;
        if (++blocks > 3 || length > 160 || !block.matches('p,figure,img,h2,h3')) return;
        const image = block.localName === 'img' ? block : block.querySelector('img');
        if (!image) continue;
        if (image.getAttribute('src')?.startsWith('/') && !image.closest('details')) {
            image.setAttribute('loading', 'eager');
            image.setAttribute('fetchpriority', 'high');
        }
        return;
    }
}

/******************************************************************************
- brief     : 按原稿路径解析正文资源，失效链接保留文字，失效图片显示说明
- param     : [in,out] body - 已清洗的正文节点
              [in] options - 构建器提供的链接和图片解析回调
              [in] headings - 正文标题列表，为缺少说明的图片提供所在小节
- Return    : 无返回值
- Note      : 仅访问 DOM 节点，代码示例中的同形文本不参与路径替换
 ******************************************************************************/
function resolveResources(body, options, headings) {
    for (const link of body.querySelectorAll('a:not(.heading-anchor)')) {
        const href = link.getAttribute('href');
        const resolved = href && options.resolveLink(href);
        if (!allowedUrl(resolved, false)) {
            link.replaceWith(...link.childNodes);
            continue;
        }
        link.setAttribute('href', resolved);
        if (!link.textContent.trim() && !link.querySelector('img')?.getAttribute('alt')?.trim()) {
            link.setAttribute('aria-label', link.getAttribute('title')?.trim() || '打开链接');
        }
    }
    const sections = new Map();
    for (const heading of headings) sections.set(heading.id, heading.text);
    let currentSection = '';
    let imageIndex = 0;
    for (const element of body.querySelectorAll('h2,h3,h4,h5,h6,img')) {
        if (element.localName !== 'img') {
            currentSection = sections.get(element.id) || '';
            continue;
        }
        const image = element;
        imageIndex++;
        const src = image.getAttribute('src');
        /* 只补充位置，不猜测图片内容或从文件名生成说明。 */
        const alt = image.getAttribute('alt')?.trim() || image.getAttribute('title')?.trim()
            || image.closest('figure')?.querySelector('figcaption')?.textContent.trim()
            || (currentSection ? currentSection + ' · 配图 ' : '正文配图 ') + imageIndex;
        image.setAttribute('alt', alt);
        if (!setImage(image, src && options.resolveImage(src, alt))) {
            const fallback = body.ownerDocument.createElement('span');
            fallback.className = 'image-fallback';
            fallback.textContent = '图片暂不可用 · ' + alt;
            image.replaceWith(fallback);
        }
    }
}

/******************************************************************************
- brief     : 在构建阶段将公式换为可读数学排版，并限制宏展开及外部资源访问
- param     : [in,out] body - 已清洗的正文节点
              [in] issue - 可选的问题记录函数
- Return    : 至少一条公式已成功排版时返回真，否则返回假
- Note      : 失败时保留 TeX 文字，报告只包含公式序号
 ******************************************************************************/
function renderMath(body, issue) {
    let hasMath = false;
    let index = 0;
    for (const token of body.querySelectorAll('code[data-math]')) {
        const displayMode = token.getAttribute('data-math') === 'display';
        index++;
        try {
            const output = katex.renderToString(token.textContent, {
                displayMode, trust: false, strict: 'ignore', throwOnError: true,
                maxExpand: 1000, maxSize: 50,
            });
            token.outerHTML = output;
            hasMath = true;
        } catch {
            token.removeAttribute('data-math');
            token.classList.add('math-fallback');
            issue?.('math', '公式 ' + index + ' 保留原文');
        }
    }
    return hasMath;
}

const languages = new Map([
    ['qt', 'cpp'], ['c++', 'cpp'], ['qss', 'css'], ['cmd', 'dos'], ['sh', 'bash'],
]);

/******************************************************************************
- brief     : 为代码块生成静态高亮和复制工具栏，图表优先使用构建期生成的图片
- param     : [in,out] body - 已清洗的正文节点
              [in] options - 图表解析及诊断回调
- Return    : 无返回值
- Note      : 未识别的语言或解析失败的图表保留原始缩进和文本
 ******************************************************************************/
function renderBlocks(body, options) {
    const document = body.ownerDocument;
    let diagramIndex = 0;
    for (const pre of body.querySelectorAll('pre')) {
        const text = pre.textContent;
        const className = pre.querySelector('code')?.className || '';
        const label = className.match(/^language-([\w#+.-]+)/)?.[1].toLowerCase() || 'text';
        const language = languages.get(label) || label;
        const block = document.createElement('div');
        block.className = 'code-block';
        if (language === 'mermaid') {
            diagramIndex++;
            const image = document.createElement('img');
            image.setAttribute('alt', 'Mermaid 图表 ' + diagramIndex);
            let asset;
            try {
                asset = options.renderDiagram?.(text);
            } catch {
                asset = null;
            }
            if (setImage(image, asset)) {
                const figure = document.createElement('figure');
                figure.className = 'diagram';
                figure.append(image);
                pre.replaceWith(figure);
                continue;
            }
            options.issue?.('diagram', '图表 ' + diagramIndex + ' 保留源码');
            const warning = document.createElement('p');
            warning.className = 'diagram-fallback';
            warning.textContent = '图表未能生成，已保留源码。';
            block.append(warning);
        }
        const code = document.createElement('code');
        code.className = 'hljs language-' + language;
        if (hljs.getLanguage(language)) {
            code.innerHTML = hljs.highlight(text, { language, ignoreIllegals: true }).value;
        } else {
            code.textContent = text;
        }
        const bar = document.createElement('div');
        bar.className = 'code-toolbar';
        bar.setAttribute('data-pagefind-ignore', '');
        const badge = document.createElement('span');
        badge.className = 'code-language';
        badge.textContent = label.toUpperCase();
        const copy = document.createElement('button');
        copy.type = 'button';
        copy.className = 'copy-code';
        copy.hidden = true;
        copy.textContent = '复制代码';
        bar.append(badge, copy);
        const container = document.createElement('pre');
        container.setAttribute('tabindex', '0');
        container.append(code);
        block.append(bar, container);
        pre.replaceWith(block);
    }
}

/******************************************************************************
- brief     : 将紧凑列表和带独立段落的列表转换为只读任务清单
- param     : [in,out] body - 已清洗的正文节点
- Return    : 无返回值
- Note      : 只处理列表项目开头的任务标记，保留列表层级和正文里的方括号
 ******************************************************************************/
function renderTasks(body) {
    const textNode = 3;
    for (const item of body.querySelectorAll('li')) {
        let text = item.firstChild;
        while (text?.nodeType === textNode && !text.data.trim()) text = text.nextSibling;
        if (text?.localName === 'p') text = text.firstChild;
        if (text?.nodeType !== textNode || !/^\[[ xX]\]\s/.test(text.data)) continue;
        const done = text.data[1] !== ' ';
        text.data = text.data.slice(3);
        const check = body.ownerDocument.createElement('input');
        check.type = 'checkbox';
        check.disabled = true;
        check.setAttribute('aria-label', done ? '已完成' : '未完成');
        if (done) check.setAttribute('checked', '');
        text.before(check);
    }
}

/******************************************************************************
- brief     : 从 Markdown 生成静态正文，供文章模板和索引构建共用
- param     : [in] body - 已去掉文章元数据的 Markdown 原文
              [in] options - 当前文件的资源解析器、图表构建器及问题记录回调
- Return    : html 为可插入文章的片段，headings 与 aliases 指示锚点，hasMath 控制公式样式
- Note      : 先清洗普通 HTML，再添加高亮、控件和公式，避免扩大原文的权限
 ******************************************************************************/
export function renderMarkdown(body, options) {
    const root = parseBody(body);
    const { headings, aliases } = buildHeadings(root);
    resolveResources(root, options, headings);
    renderBlocks(root, options);
    prioritizeLeadImage(root);
    const hasMath = renderMath(root, options.issue);
    renderTasks(root);
    let index = 0;
    for (const table of root.querySelectorAll('table')) {
        const caption = table.querySelector('caption')?.textContent.trim();
        const label = '表格 ' + ++index + (caption ? ' · ' + caption : '');
        const region = root.ownerDocument.createElement('div');
        region.className = 'table-scroll';
        region.setAttribute('tabindex', '0');
        region.setAttribute('role', 'region');
        region.setAttribute('aria-label', label);
        table.before(region);
        region.append(table);
    }
    return { html: serializeBody(root), headings, aliases, hasMath };
}
