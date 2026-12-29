import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { parseHTML } from 'linkedom';
import { analyzeMarkdown, renderMarkdown } from '../../src/lib/markdown/index.mjs';

const fence = '\x60\x60\x60';

/******************************************************************************
- brief     : 为每个用例独立记录路径解析、图表与诊断结果
- param     : [in] body - 待渲染 Markdown
              [in] diagram - 可选的图表生成结果
              [in] title - 页面已显示的文章标题
- Return    : 正文节点、渲染元信息及回调记录
- Note      : 测试仅使用内存中的资源映射，不请求外部图片
 ******************************************************************************/
function inspect(body, diagram = null, title = 'note') {
    const links = [];
    const images = [];
    const issues = [];
    const diagrams = [];
    const options = {
        source: 'blog/unit/note.md',
        title,
        /******************************************************************************
        - brief     : 模拟站内地址映射并记录源链接
        - param     : [in] url - 源链接
        - Return    : 目标地址，待审稿返回 null
        - Note      : None
         ******************************************************************************/
        resolveLink(url) {
            links.push(url);
            if (url === './draft.md') return null;
            return url.startsWith('./') ? '/notes/target/' : url;
        },
        /******************************************************************************
        - brief     : 模拟预览图生成与缺图处理
        - param     : [in] url - 图片路径
                      [in] alt - 替代文字
        - Return    : 已知图片返回带尺寸的预览信息，缺图返回 null
        - Note      : 宽高单位为像素
         ******************************************************************************/
        resolveImage(url, alt) {
            images.push({ url, alt });
            if (url === 'missing.png') return null;
            if (url.startsWith('https://')) return { src: url, original: '/full.png' };
            return { src: '/preview.webp', width: 640, height: 480, original: '/full.png', srcset: '/preview.webp 640w' };
        },
        /******************************************************************************
        - brief     : 记录传给图表生成器的源码
        - param     : [in] source - 图表文本
        - Return    : 用例指定的图表或 null
        - Note      : None
         ******************************************************************************/
        renderDiagram(source) {
            diagrams.push(source);
            if (diagram instanceof Error) throw diagram;
            return diagram;
        },
        /******************************************************************************
        - brief     : 暂存问题供断言检查
        - param     : [in] kind - 诊断类别
                      [in] detail - 诊断说明
        - Return    : 无返回值
        - Note      : None
         ******************************************************************************/
        issue(kind, detail) {
            issues.push({ kind, detail });
        },
    };
    const result = renderMarkdown(body, options);
    const { document } = parseHTML('<!doctype html><html><body>' + result.html + '</body></html>');
    return { ...result, root: document.body, links, images, issues, diagrams };
}

/******************************************************************************
- brief     : 检查正文标题和代码不进入摘要，开头的同名标题保留锚点
- param     : None
- Return    : 无返回值
- Note      : None
 ******************************************************************************/
function metadata() {
    const body = ['# **串口** 收发', '', fence + 'c', '# 示例标题', fence, '', '文章[内容](./a.md)。'].join('\n');
    assert.deepEqual(analyzeMarkdown(body), { summary: '文章内容。' });
    assert.deepEqual(analyzeMarkdown('# A\n# B'), { summary: '' });
    assert.deepEqual(analyzeMarkdown('# 只有标题'), { summary: '', empty: true });
    assert.deepEqual(analyzeMarkdown('![未加载](./x.png)'), { summary: '' });
    assert.equal(analyzeMarkdown('诊断'.repeat(80)).summary.length, 100);
    assert.equal(analyzeMarkdown('<script>私有</script>\n\n正文').summary, '正文');
    const { root, aliases } = inspect(body, null, '串口 收发');
    assert.equal(root.querySelectorAll('h1,h2').length, 0);
    assert.equal(root.querySelectorAll('[id="串口 收发"]').length, 1);
    assert.ok(root.ownerDocument.getElementById(aliases['串口 收发']));
}

/******************************************************************************
- brief     : 确保与文章标题不同的开头小节和正文中的一级标题都可以定位
- param     : None
- Return    : None
- Note      : 旧书签仍按原文中的一级标题生成
 ******************************************************************************/
function sectionTitles() {
    const text = '问：两种通道有何区别？';
    for (const start of ['', '背景说明。\n\n']) {
        const result = inspect(start + '# ' + text + '\n\n## 举例\n\n示例。', null, '02-角色和通道');
        assert.equal(result.headings.length, 2);
        assert.equal(result.headings[0].text, text);
        assert.equal(result.headings[1].text, '举例');
        assert.equal(result.root.querySelector('h1'), null);
        assert.equal(result.root.querySelector('h2').id, result.aliases[text]);
        assert.equal(result.root.querySelector('h3').id, result.aliases['举例']);
    }
    const repeated = inspect('引言。\n\n# 同名', null, '同名');
    assert.equal(repeated.headings[0].text, '同名');
    const linked = inspect('# [同名](./note.md)\n\n正文', null, '同名');
    assert.ok(linked.root.querySelector('h2 a[href="/notes/target/"]'));
}

/******************************************************************************
- brief     : 核对旧书签映射、重复标题与级别跳跃
- param     : None
- Return    : 无返回值
- Note      : None
 ******************************************************************************/
function anchors() {
    const { root, headings, aliases } = inspect('# 标题\n### 1.1.1 线缆冗余的作用\n### 重名\n### 重名\n# 标题');
    assert.equal(headings.length, 5);
    assert.equal(root.querySelectorAll('h1').length, 0);
    assert.equal(root.querySelectorAll('h2').length, 2);
    assert.equal(root.querySelectorAll('h3').length, 3);
    assert.equal(aliases['h1-u6807u9898'], headings[0].id);
    assert.equal(aliases['h3-1-1-1-'], headings[1].id);
    assert.equal(aliases['1.1.1 线缆冗余的作用'], headings[1].id);
    assert.equal(aliases['重名'], headings[2].id);
    assert.notEqual(headings[2].id, headings[3].id);
    assert.equal(new Set(Array.from(root.querySelectorAll('[id]'), idOf)).size, root.querySelectorAll('[id]').length);
    assert.equal(root.querySelectorAll('.heading-anchor').length, 5);
    assert.equal(root.querySelector('.heading-anchor').getAttribute('aria-label'), '链接到本节 · 标题');
}

/******************************************************************************
- brief     : 取出 DOM 锚点名，供测试检查唯一性
- param     : [in] element - 有 id 的 HTML 节点
- Return    : 原始 id 字符串
- Note      : None
 ******************************************************************************/
function idOf(element) {
    return element.id;
}

/******************************************************************************
- brief     : 验证 Markdown 和原生 HTML 使用同一组资源解析回调
- param     : None
- Return    : 无返回值
- Note      : None
 ******************************************************************************/
function resources() {
    for (const title of ['# 标题 ![插图](missing.png)', '# ![插图](missing.png)']) {
        const heading = inspect(title);
        assert.equal(heading.root.querySelector('h1'), null);
        assert.equal(heading.images.length, 1);
        assert.ok(heading.root.querySelector('.image-fallback'));
    }
    const body = [
        '[原文](./%E4%B8%AD%20A.md#x) [草稿](./draft.md) ![图](../img/a.png)',
        '<div><a href="https://example.org/n"><img src="https://example.org/a.png" alt="外图"></a></div>',
        '', '![缺图](missing.png)',
        '', fence + 'html', '<img src="example.png">', '[示例](./a.md)', fence,
    ].join('\n');
    const { root, images, links } = inspect(body);
    assert.equal(images.length, 3);
    assert.equal(links.length, 3);
    assert.equal(root.querySelector('a').getAttribute('href'), '/notes/target/');
    assert.equal(root.querySelectorAll('a').length, 2);
    assert.equal(root.querySelectorAll('img').length, 2);
    assert.equal(root.querySelectorAll('img').at(-1).getAttribute('data-original'), '/full.png');
    assert.equal(root.querySelectorAll('img').at(-1).getAttribute('referrerpolicy'), 'no-referrer');
    assert.equal(root.querySelector('img').getAttribute('srcset'), '/preview.webp 640w');
    assert.equal(root.querySelector('.image-fallback').textContent, '图片暂不可用 · 缺图');
    assert.equal(root.querySelector('pre > code').textContent, '<img src="example.png">\n[示例](./a.md)\n');
}

/******************************************************************************
- brief     : 核对正文首屏、本地后续图片和外部图片的加载策略
- param     : None
- Return    : 无返回值
- Note      : 远程资源仅通过模拟解析器返回，不发起网络请求
 ******************************************************************************/
function loadingStrategy() {
    const { root } = inspect('# 笔记\n\n导读\n\n![首图](local.png)\n\n![后续](next.png)');
    assert.equal(root.querySelector('img').getAttribute('loading'), 'eager');
    assert.equal(root.querySelector('img').getAttribute('fetchpriority'), 'high');
    assert.equal(root.querySelectorAll('img').at(-1).getAttribute('loading'), 'lazy');
    assert.equal(root.querySelectorAll('img[fetchpriority]').length, 1);
    const far = inspect('正文'.repeat(200) + '\n\n![图](local.png)');
    assert.equal(far.root.querySelector('img').getAttribute('loading'), 'lazy');
    const remote = inspect('![](https://example.org/image.png)');
    assert.equal(remote.root.querySelector('img').getAttribute('loading'), 'lazy');
    assert.equal(remote.root.querySelector('img').getAttribute('referrerpolicy'), 'no-referrer');
    assert.equal(inspect('[![](local.png)](./x.md)').root.querySelector('a').getAttribute('aria-label'), '打开链接');
}

/******************************************************************************
- brief     : 检查旧文里的 HTML 只能保留静态内容和有限的表格样式
- param     : None
- Return    : 无返回值
- Note      : 回调不能收到被过滤的地址
 ******************************************************************************/
function safeContent() {
    const { root, html, links, images } = inspect([
        '<div style="color:red" onclick="example()" id="main">',
        '<a href="javascript:example()">文字</a>',
        '<img src="data:text/html,example" onerror="example()" alt="图片">',
        '<script>不应进入正文</script><iframe>不应进入正文</iframe>',
        '<svg><title>不应进入正文</title></svg>',
        '<details><summary>提示</summary>说明</details></div>',
        '<table><caption>说明</caption><tr><td colspan="2" style="text-align:right;color:red">数据</td></tr></table>',
        '', '|十进制|十六进制|', '|---:|:---|', '|16|0x10|', '',
        '- [x] 已完成', '- [ ] 待处理',
    ].join('\n'));
    assert.doesNotMatch(html, /不应进入正文|example|color:red|javascript:|data:text|id="main"/);
    assert.equal(links.length + images.length, 0);
    assert.equal(root.querySelector('details summary').textContent, '提示');
    assert.equal(root.querySelectorAll('.table-scroll > table').length, 2);
    assert.equal(root.querySelector('.table-scroll').getAttribute('aria-label'), '表格 1 · 说明');
    assert.equal(root.querySelectorAll('.table-scroll').at(-1).getAttribute('aria-label'), '表格 2');
    assert.equal(root.querySelector('td').getAttribute('colspan'), '2');
    assert.match(root.querySelector('td').getAttribute('style'), /text-align:\s*right/);
    assert.equal(root.querySelectorAll('input[type="checkbox"][disabled]').length, 2);
    assert.equal(root.querySelectorAll('input[checked]').length, 1);
    const loose = inspect('- [X] 步骤一\n\n- [ ] 步骤二\n\n- 这不是 [x] 任务');
    assert.equal(loose.root.querySelectorAll('li > p > input').length, 2);
    assert.equal(loose.root.querySelectorAll('li').at(-1).textContent.trim(), '这不是 [x] 任务');
}

/******************************************************************************
- brief     : 正常数学公式使用 KaTeX，错误保留源码且诊断不含原文
- param     : None
- Return    : 无返回值
- Note      : None
 ******************************************************************************/
function math() {
    const { root, hasMath, issues } = inspect('行内 $x^2$。\n\n$$\nq = xi + yj\n$$\n\n$\\invalidExampleMacro$');
    assert.equal(hasMath, true);
    assert.equal(root.querySelectorAll('.katex').length, 2);
    assert.equal(root.querySelectorAll('.katex-display').length, 1);
    assert.equal(root.querySelector('.math-fallback').textContent, '\\invalidExampleMacro');
    assert.equal(issues.length, 1);
    assert.doesNotMatch(JSON.stringify(issues), /invalidExampleMacro/);
    assert.equal(inspect(fence + 'c\n$x$\n' + fence).hasMath, false);
}

/******************************************************************************
- brief     : 核对图表生成、失败回退和多语言代码工具栏
- param     : None
- Return    : 无返回值
- Note      : None
 ******************************************************************************/
function diagrams() {
    const code = 'graph TD\n  A --> B\n';
    const body = fence + 'mermaid\n' + code + fence;
    const rendered = inspect(body, { src: '/diagram.svg', width: 500, height: 250 });
    assert.deepEqual(rendered.diagrams, [code]);
    assert.equal(rendered.root.querySelector('figure.diagram img').getAttribute('src'), '/diagram.svg');
    assert.equal(rendered.root.querySelectorAll('pre').length, 0);
    const fallback = inspect(body);
    assert.equal(fallback.root.querySelector('pre > code').textContent, code);
    assert.equal(fallback.issues.length, 1);
    assert.doesNotMatch(JSON.stringify(fallback.issues), /graph TD/);
    const failed = inspect(body, new Error('图表异常细节'));
    assert.equal(failed.root.querySelector('pre > code').textContent, code);
    assert.deepEqual(failed.issues, fallback.issues);
    assert.doesNotMatch(failed.html, /异常细节/);
    const { root } = inspect(fence + 'c++\n  int i = 3;\n' + fence);
    assert.equal(root.querySelectorAll('.code-toolbar button.copy-code[hidden]').length, 1);
    assert.equal(root.querySelector('pre > code.hljs.language-cpp').textContent, '  int i = 3;\n');
    assert.ok(root.querySelectorAll('pre > code span').length > 0);
}

/******************************************************************************
- brief     : 检查代码节点中是否有指定的 FreeRTOS 调用
- param     : [in] element - 已生成的代码块
- Return    : 包含目标标识符时为真
- Note      : None
 ******************************************************************************/
function hasSemaphore(element) {
    return element.textContent.includes('xSemaphoreTake');
}

/******************************************************************************
- brief     : 用实际长文、例程和公式笔记复测旧书签与渲染结果
- param     : None
- Return    : 无返回值
- Note      : 仅读取既有笔记，图片与图表使用测试回调
 ******************************************************************************/
function repositoryNotes() {
    const base = new URL('../../blog/', import.meta.url);
    const ethercat = inspect(readFileSync(new URL('工控/EtherCAT/冗余/EtherCAT冗余很详细版.md', base), 'utf8'));
    assert.equal(ethercat.diagrams.length, 4);
    assert.equal(ethercat.images.length, 26);
    assert.equal(ethercat.aliases['1.1.1 线缆冗余的作用'], ethercat.aliases['h3-1-1-1-']);
    assert.ok(ethercat.aliases['1.1.1 线缆冗余的作用']);
    const free = inspect(readFileSync(new URL('嵌入式与硬件/FreeRTOS/例程/06-FreeRtos互斥量（优先级继承）例程.md', base), 'utf8'));
    assert.ok(Array.from(free.root.querySelectorAll('pre > code')).some(hasSemaphore));
    const quaternion = inspect(readFileSync(new URL('嵌入式与硬件/机器人/陀螺仪解算/02-四元数.md', base), 'utf8'));
    assert.ok(quaternion.root.querySelectorAll('.katex-display').length > 0);
    assert.equal(quaternion.issues.length, 0);
}

/******************************************************************************
- brief     : 显式 HTML 书签兼容旧地址，保留普通链接并拒绝危险名称
- param     : None
- Return    : 无返回值
- Note      : 重复的片段只保留第一个节点
 ******************************************************************************/
function bookmarks() {
    const { root, aliases, headings, links } = inspect([
        '# <a name="intro"></a>简介',
        '<a id="part-1" name="小节"></a>开头',
        '## <a id="overview"></a>概览',
        '<a name="part-1" href="./note.md" onclick="example()">跳转</a>',
        '<a id="__proto__" name="main"></a><a name="reader-menu"></a>',
        '<a id="invalid whitespace"></a><a href="#小节">前言</a>',
    ].join('\n'));
    assert.equal(aliases['part-1'], aliases['小节']);
    assert.ok(aliases['小节']);
    assert.equal(aliases.overview, headings[1].id);
    assert.equal(aliases.intro, headings[0].id);
    assert.equal(aliases.intro, aliases['简介']);
    assert.equal(root.querySelectorAll('[id="part-1"]').length, 1);
    assert.equal(root.querySelectorAll('[id="main"],[id="reader-menu"],[id="__proto__"],[onclick],[name]').length, 0);
    assert.equal(Object.hasOwn(aliases, '__proto__'), false);
    assert.equal(aliases['invalid whitespace'], undefined);
    assert.equal(root.querySelector('a[href="/notes/target/"]').textContent, '跳转');
    assert.equal(links.length, 2);
}

/******************************************************************************
- brief     : 复查 HTML 实体、空元素和代码空白在输出后能否正确还原
- param     : None
- Return    : 无返回值
- Note      : 对重新解析的片段断言，避免只核对序列化前的内存对象
 ******************************************************************************/
function roundTrip() {
    const code = '\tif (a < b && flag) {\n\t  puts("&amp;");\n\t}\n\n';
    const { root, headings, aliases } = inspect([
        '## 数据 &amp; &lt;比较&gt; &amp;lt; "A"',
        '', '<a href="https://example.org/?a=1&amp;copy;=2" title="&amp;quot; &lt;说明&gt;">链接</a>',
        '<br><img src="test.png" alt="&amp;lt; &amp; &quot;样例&quot;"><hr>',
        '', fence + 'c', code + fence, '', '$a < b$',
    ].join('\n'));
    const heading = '数据 & <比较> &lt; "A"';
    assert.equal(headings[0].text, heading);
    assert.equal(aliases[heading], headings[0].id);
    assert.equal(root.ownerDocument.getElementById(heading).id, heading);
    assert.equal(root.querySelector('a[title]').getAttribute('href'), 'https://example.org/?a=1&copy;=2');
    assert.equal(root.querySelector('a[title]').title, '&quot; <说明>');
    assert.equal(root.querySelector('img').getAttribute('alt'), '&lt; & "样例"');
    assert.equal(root.querySelectorAll('br,img,hr').length, 3);
    assert.equal(root.querySelector('pre > code').textContent, code);
    assert.equal(root.querySelector('math annotation').textContent, 'a < b');
}

/******************************************************************************
- brief     : 图片优先保留原作者说明，仅在缺失时补充所在小节与顺序
- param     : None
- Return    : 无返回值
- Note      : 原图缺失时也应保留说明，避免将私有文件名拼入替代文字
 ******************************************************************************/
function imageDescriptions() {
    const { root, images } = inspect([
        '# 文章', '', '![](local.png)', '', '## **总线** 检查', '',
        '![作者的说明](local.png "标题")', '', '![](local.png "标题")', '',
        '<figure><img src="example.png" alt=" "><figcaption>作者的图注</figcaption></figure>',
        '', '![](unknown.png)', '', '### 端口', '', '![](missing.png)',
    ].join('\n'));
    assert.equal(images[0].alt, '文章 · 配图 1');
    assert.equal(images[1].alt, '作者的说明');
    assert.equal(images[2].alt, '标题');
    assert.equal(images[3].alt, '作者的图注');
    assert.equal(images[4].alt, '总线 检查 · 配图 5');
    assert.equal(root.querySelectorAll('img').at(-1).getAttribute('alt'), images[4].alt);
    assert.equal(root.querySelector('.image-fallback').textContent, '图片暂不可用 · 端口 · 配图 6');
}

test('纯文本摘要和重复文章标题的锚点', metadata);
test('正文提问保留为可定位的小节', sectionTitles);
test('保留图片说明，空标签仅补充小节和顺序', imageDescriptions);
test('HTML 实体、空元素、公式和代码缩进可往返', roundTrip);
test('旧版 HTML 书签保留安全定位点', bookmarks);
test('兼容旧目录，重复标题分配唯一地址', anchors);
test('链接和图片只解析一次，代码中的示例保持原样', resources);
test('首屏本地图优先，后续图片与远程图片延迟加载', loadingStrategy);
test('清洗主动内容，保留表格、折叠说明与任务清单', safeContent);
test('行内和块公式排版，错误只报告位置', math);
test('静态图表、源码兜底和复制按钮', diagrams);
test('实际笔记覆盖 EtherCAT、FreeRTOS 和四元数', repositoryNotes);
