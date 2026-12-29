import assert from 'node:assert/strict';
import { mkdirSync, mkdtempDisposableSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';
import { test } from 'node:test';
import { moved } from '../../src/data/selection.mjs';
import { catalogFiles, collectFiles } from '../../src/lib/catalog.mjs';
import { externalURL, localTarget } from '../../src/lib/media.mjs';
import {
    articleId, containsCredential, permittedPath, reviewText, splitFrontmatter,
} from '../../src/lib/policy.mjs';

/******************************************************************************
- brief     : 在独立的临时目录内枚举合成材料，并走与正式站点相同的收录流程
- param     : [in] contents - 相对路径和合成文件内容的对应表
              [in] renames  - 仅对当前用例生效的旧路径和新路径列表
- Return    : 收录记录和旧路径映射，输入不合法时保留被测模块的原始异常
- Note      : 1. 同步执行，测试进程内临时更改工作目录和迁移表，退出前恢复
              2. 仅清理系统临时目录下本函数创建的目录，不读写原笔记
 ******************************************************************************/
function inspectCatalog(contents, renames = []) {
    const base = realpathSync(tmpdir());
    using temporary = mkdtempDisposableSync(join(base, 'chaohuaxishi-tests-'));
    const folder = realpathSync(temporary.path);
    assert.equal(dirname(folder), base);
    const previous = process.cwd();
    const oldMoves = moved.splice(0, moved.length, ...renames);
    try {
        process.chdir(folder);
        for (const [source, content] of Object.entries(contents)) {
            const target = resolve(folder, source);
            assert.ok(target.startsWith(folder + sep));
            mkdirSync(dirname(target), { recursive: true });
            writeFileSync(target, content, { flag: 'wx' });
        }
        return catalogFiles(collectFiles('projects', collectFiles('blog')));
    } finally {
        moved.splice(0, moved.length, ...oldMoves);
        process.chdir(previous);
    }
}

/******************************************************************************
- brief     : 检查默认文件名、显式元数据、旧个人页和非文章文件
- param     : None
- Return    : None
- Note      : CRLF 和 UTF-8 BOM 与常见 Windows 编辑器保持一致
 ******************************************************************************/
function noteMetadata() {
    const plain = 'blog/Linux/串口/2-读写.md';
    const custom = 'blog/Linux/串口/10-记录.md';
    const about = 'blog/ABOUT/About Me.md';
    const catalog = inspectCatalog({
        [plain]: '# 串口收发\n\n用循环缓冲区记录字节。',
        [custom]: [
            '\uFEFF---', 'title: 通信记录', 'summary: 记录帧长度', 'tags: [UART, 日志]',
            'slug: serial-log', 'date: 2024-02-29', 'updated: 2025-01-01', '---', '# 原标题',
        ].join('\r\n'),
        'blog/Linux/串口/11-无标题.md': '不含标题。',
        'blog/Linux/串口/12-多标题.md': '# 设备\n# 驱动',
        'blog/Linux/串口/13-留空.md': '  \n\t',
        'blog/Linux/串口/文件无扩展名': '仅供测试',
        'blog/Linux/串口/示例.html': '<p>不应成为文章</p>',
        [about]: '合成个人页',
    });
    assert.equal(catalog.rows.length, 6);
    assert.equal(catalog.entries.length, 4);
    const [first, second, third, fourth] = catalog.entries;
    assert.equal(first.item.source, plain);
    assert.equal(first.item.title, '2-读写');
    assert.equal(first.item.summary, '用循环缓冲区记录字节。');
    assert.equal(first.item.date, undefined);
    assert.equal(first.item.updated, undefined);
    assert.equal(first.item.category, 'Linux');
    assert.equal(first.item.directory, 'Linux/串口');
    assert.equal(first.item.url, '/notes/' + articleId(plain) + '/');
    assert.equal(second.item.url, '/notes/serial-log/');
    assert.equal(second.item.title, '通信记录');
    assert.equal(second.item.summary, '记录帧长度');
    assert.equal(second.item.date, '2024-02-29');
    assert.equal(second.item.updated, '2025-01-01');
    assert.deepEqual(second.item.tags, ['UART', '日志']);
    assert.equal(second.body, '# 原标题');
    assert.equal(third.item.title, '11-无标题');
    assert.equal(fourth.item.title, '12-多标题');
    assert.equal(catalog.legacy.get(about), '/about/');
    assert.equal(catalog.legacy.get(custom), second.item.url);
    assert.equal(catalog.legacy.size, 5);
}

/******************************************************************************
- brief     : 验证普通和精选笔记保留文件编号，正文中的提问不替换文章标题
- param     : None
- Return    : None
- Note      : 在隔离目录创建同名测试文件，验证精选笔记仍沿用固定地址
 ******************************************************************************/
function filenameTitles() {
    const question = '背景说明。\n\n# 问：两种通道有何区别？\n\n具体回答。';
    const ordinary = 'blog/工控/工业以太网/EtherNetIP/02-EtherNETIP的角色和通道.md';
    const selected = 'blog/嵌入式与硬件/通信协议/MQTT/02-MQTT发布#订阅模式介绍.md';
    const blank = 'blog/Linux/003-协议.v2+A.MD';
    const catalog = inspectCatalog({
        [ordinary]: question,
        [selected]: '# 通信方式\n\n正文',
        [blank]: '---\ntitle: "   "\n---\n' + question,
    });
    assert.equal(catalog.entries.length, 3);
    const titles = new Map();
    for (const { item } of catalog.entries) {
        titles.set(item.source, item.title);
        assert.equal(item.listTitle, undefined);
    }
    assert.equal(titles.get(ordinary), '02-EtherNETIP的角色和通道');
    assert.equal(titles.get(selected), '02-MQTT发布#订阅模式介绍');
    assert.equal(titles.get(blank), '003-协议.v2+A');
    for (const row of catalog.rows) assert.equal(row.titleSource, '文件名');
    assert.equal(catalog.legacy.get(selected), '/notes/mqtt-publish-subscribe/');
    const custom = inspectCatalog({ [selected]: '---\ntitle: 作者指定标题\n---\n' + question });
    assert.equal(custom.entries[0].item.title, '作者指定标题');
    assert.equal(custom.rows[0].titleSource, '元数据');
    assert.equal(custom.legacy.get(selected), catalog.legacy.get(selected));
}

/******************************************************************************
- brief     : 检查目录允许范围、草稿、敏感文本和未公开附件的排除行为
- param     : None
- Return    : None
- Note      : 标记和示例文本均为测试合成值，不使用实际凭据
 ******************************************************************************/
function privacy() {
    const marker = 'client' + 'Secret';
    const blocked = {
        'blog/未批准/说明.md': '只有目录未批准',
        'blog/工控/项目资料/草图.md': '---\npublic: true\n---\n只作草图',
        'blog/Linux/drafts/记录.md': '未整理',
        'blog/工具/草稿.md': '---\ndraft: true\npublic: true\n---\n待整理',
        'blog/工具/个人.md': '---\npublic: false\n---\n未公开',
        'blog/工具/带引号.md': '---\n"draft": true\n---\n未公开',
        'blog/工具/缩进.md': "---\n  'public': false\n---\n未公开",
        'blog/工具/短元数据.md': '---\n{draft: true}\n---\n未公开',
        'blog/工具/空行.md': '\r\n  ---\r\n  draft: true\r\n  ---\r\n未公开',
        'blog/工具/待审/未完成.md': '---\ndraft: true\n',
        'blog/工具/草稿/编码.md': Buffer.from([0xff, 0xfe]),
        'blog/工具/13700000000.md': '合成文件名',
        'blog/工具/.private/未完成.md': '不在公开范围',
        'blog/工具/.obsidian/模板.md': '模板说明',
        'blog/工具/尚无正文.md': '# 仅有标题',
        'blog/工具/注释.md': '<!-- 未完成 -->',
        'blog/工具/配置.md': marker + ' = SYNTHETIC_ONLY',
        'blog/工具/参数.md': '---\nsummary: password = SYNTHETIC_ONLY\n---\n参数',
        'blog/工具/路径.md': '[示例](file:///C:/synthetic/demo.md)',
        'blog/工具/备注.md': '仅供内部使用',
    };
    assert.ok(containsCredential(marker));
    assert.equal(containsCredential('普通公开笔记'), false);
    assert.ok(reviewText('password: SYNTHETIC_ONLY'));
    for (const key of ['ACCESS_TOKEN', 'API_KEY', 'GITHUB_TOKEN', 'test-api-key', 'appSecret']) {
        assert.ok(reviewText(key + ' = SYNTHETIC_ONLY'));
    }
    const catalog = inspectCatalog(blocked);
    assert.equal(catalog.entries.length, 0);
    assert.equal(catalog.rows.length, Object.keys(blocked).length);
    assert.equal(catalog.legacy.size, 0);
    assert.equal(catalog.routes.size, 0);
    for (const row of catalog.rows) {
        assert.ok(row.reason, row.source);
        assert.equal(row.url, undefined);
    }
    assert.doesNotMatch(JSON.stringify(catalog.rows), /SYNTHETIC_ONLY/u);
    assert.ok(permittedPath('blog/Linux/串口/截图.png'));
    assert.ok(permittedPath('img/串口/波形.png'));
    for (const path of ['img/private/a.png', 'blog/Linux/草稿/a.png', 'blog/linux/a.png',
        'blog/Linux/../工具/a.md', 'blog/Linux/./a.md', 'blog/Linux/.git/HEAD', 'img\\test.png']) {
        assert.equal(permittedPath(path), false, path);
    }
}

/******************************************************************************
- brief     : 检查项目收录必须获得明确公开授权，且每个履历字段都有内容
- param     : None
- Return    : None
- Note      : 项目不进入旧笔记书签映射
 ******************************************************************************/
function projectRequirements() {
    const fields = {
        title: '合成练习', summary: '生成测试输入', role: '测试用例编写',
        decision: '本地生成', result: '输入可重复', evidence: '测试记录',
    };
    const complete = [];
    const entries = {};
    for (const [key, value] of Object.entries(fields)) complete.push(key + ': ' + value);
    const full = complete.join('\n') + '\n---\n练习正文';
    entries['projects/approved.md'] = '---\npublic: true\n' + full;
    entries['projects/undecided.md'] = '---\n' + full;
    entries['projects/hidden.md'] = '---\npublic: false\n' + full;
    entries['projects/draft.md'] = '---\npublic: true\ndraft: true\n' + full;
    for (const key of Object.keys(fields)) {
        const missing = full.replace(key + ': ' + fields[key], key + ': "  "');
        entries['projects/no-' + key + '.md'] = '---\npublic: true\n' + missing;
    }
    const catalog = inspectCatalog(entries);
    assert.equal(catalog.rows.length, Object.keys(entries).length);
    assert.equal(catalog.entries.length, 1);
    assert.equal(catalog.legacy.size, 0);
    const { item } = catalog.entries[0];
    assert.equal(item.source, 'projects/approved.md');
    assert.match(item.url, /^\/projects\/[^/]+\/$/u);
    for (const [key, value] of Object.entries(fields)) assert.equal(item[key], value);
}

/******************************************************************************
- brief     : 核对不合法的元数据和编码均被拒绝，正文中的分隔线不影响识别
- param     : None
- Return    : None
- Note      : None
 ******************************************************************************/
function invalidMetadata() {
    const path = 'blog/Linux/test.md';
    const plain = '第一段\n---\n示例\n---\n下一段';
    assert.deepEqual(splitFrontmatter(plain, path), { meta: {}, body: plain });
    assert.equal(splitFrontmatter('    code\n', path).body, '    code\n');
    assert.throws(splitFrontmatter.bind(null, '---\nDraft: true\n---\n未公开', path), /公开字段/u);
    for (const field of ['draft: "false"', 'public: 1', 'tags: UART', 'tags: [标签, 12]',
        'title: 0', 'date: 2023-02-29', 'updated: 2024-1-1', 'tags: [未闭合']) {
        const invalid = '---\n' + field + '\n---\n正文';
        assert.throws(splitFrontmatter.bind(null, invalid, path), /布尔值|标签|文本|日期|YAML/u);
    }
    assert.throws(inspectCatalog.bind(null, { [path]: Buffer.from([0xff, 0xfe]) }), TypeError);
}

/******************************************************************************
- brief     : 防止较长的未闭合元数据把后续草稿标记当作正文公开
- param     : None
- Return    : None
- Note      : 公开控制字段既可能出现在开头，也可能位于较长摘要之后
 ******************************************************************************/
function unfinishedFrontmatter() {
    const path = 'blog/Linux/草图.md';
    for (const field of ['draft: true', 'public: false', '"draft": true']) {
        const text = '---\nsummary: ' + '合成文本'.repeat(250) + '\n' + field + '\n正文';
        assert.throws(splitFrontmatter.bind(null, text, path), /元数据|YAML/u);
    }
}

/******************************************************************************
- brief     : 检查新旧书签映射、重复路由、同标题及文件名中的特殊字符
- param     : None
- Return    : None
- Note      : 旧文迁移后必须沿用原始地址，不能同时保留同路径的第二份原文
 ******************************************************************************/
function routes() {
    const oldPath = 'blog/工控/记录 A+B#1.md';
    const current = 'blog/工控/资料/新记录.md';
    const title = '# 同题\n\n正文';
    const collision = '---\nslug: same-address\n---\n' + title;
    const sources = [oldPath, 'blog/工控/记录 A B#1.md', 'blog/工控/记录 A+B#1？.md'];
    const files = {};
    for (const source of sources) files[source] = '---\ntitle: 同题\n---\n' + title;
    const catalog = inspectCatalog(files);
    assert.equal(catalog.legacy.size, sources.length);
    assert.equal(new Set(catalog.legacy.values()).size, sources.length);
    const labels = new Set();
    for (const {item} of catalog.entries) labels.add(item.listTitle);
    assert.equal(labels.size, sources.length);
    for (const path of sources) {
        const params = new URLSearchParams('tid=' + encodeURIComponent(path));
        assert.equal(catalog.legacy.get(params.get('tid')), '/notes/' + articleId(path) + '/');
    }
    const renamed = inspectCatalog({ [current]: title }, [[oldPath, current]]);
    assert.equal(renamed.entries[0].item.title, '新记录');
    assert.equal(renamed.legacy.get(current), catalog.legacy.get(oldPath));
    assert.equal(renamed.legacy.get(oldPath), renamed.legacy.get(current));
    /* 默认地址会先触发重复路由，用不同地址单独覆盖旧文件仍存在的迁移校验。 */
    const moves = [[oldPath, current]];
    const duplicated = { [current]: title, [oldPath]: title };
    const twoRoutes = { [current]: title, [oldPath]: '---\nslug: old-note\n---\n' + title };
    const sharedSlug = { [current]: collision, [oldPath]: collision };
    assert.throws(inspectCatalog.bind(null, duplicated, moves), /地址冲突/u);
    assert.throws(inspectCatalog.bind(null, twoRoutes, moves), /迁移映射/u);
    assert.throws(inspectCatalog.bind(null, sharedSlug), /地址冲突/u);
    assert.throws(inspectCatalog.bind(null, { [current]: '---\nslug: ethercat-wireshark\n---\n普通笔记' }), /地址冲突/u);
    for (const slug of ['browse', 'Bad', '../escape', 'a/b', 'x'.repeat(97)]) {
        assert.throws(articleId.bind(null, current, slug), /地址/u);
    }
}

/******************************************************************************
- brief     : 检查大小写、百分号解码、井号文件名、相对图片及越界访问
- param     : None
- Return    : None
- Note      : 文件集合使用真实大小写，避免 Windows 自动忽略差异
 ******************************************************************************/
function resourcePaths() {
    const source = 'blog/Linux/例程/说明.md';
    const note = 'blog/Linux/例程/A+B #2.md';
    const image = 'img/Uart.png';
    const files = new Set([source, note, image]);
    assert.deepEqual(localTarget(source, '../../../img/Uart.png', files), { path: image, hash: '' });
    assert.deepEqual(localTarget(source, '/img/Uart.png', files), { path: image, hash: '' });
    assert.deepEqual(localTarget(source, 'A+B #2.md', files), { path: note, hash: '' });
    assert.deepEqual(localTarget(source, 'A+B #2.md#节', files), { path: note, hash: '#节' });
    assert.deepEqual(localTarget(source, 'A%2BB%20%232.md#节', files), { path: note, hash: '#节' });
    for (const path of ['/img/uart.png', '/img/Uart%252Epng', 'bad%ZZ', '../../../../img/Uart.png',
        '/%2fimg/Uart.png', 'file:///C:/synthetic.png', '//example.invalid/Uart.png', '..\\file.png']) {
        assert.equal(localTarget(source, path, files), null, path);
    }
}

/******************************************************************************
- brief     : 检查本地文章链接带查询参数时仍定位原小节
- param     : None
- Return    : None
- Note      : None
 ******************************************************************************/
function queryAndFragment() {
    const source = 'blog/Linux/说明.md';
    const note = 'blog/Linux/下一篇.md';
    const result = localTarget(source, './下一篇.md?mode=compact#小节', new Set([note]));
    assert.deepEqual(result, { path: note, hash: '#小节' });
}

/******************************************************************************
- brief     : 检查远程链接与图片的不同协议要求，拦截内部地址及带凭据的请求
- param     : None
- Return    : None
- Note      : 测试只解析地址，不发起网络请求
 ******************************************************************************/
function remoteAddresses() {
    const insecure = 'http://example.invalid/test.png';
    assert.equal(externalURL(insecure), insecure);
    assert.equal(externalURL(insecure, true), null);
    assert.equal(externalURL('//example.invalid/a.png', true), 'https://example.invalid/a.png');
    for (const url of ['https://127.0.0.1/test', 'https://localhost/test', 'https://192.168.0.1/test',
        'https://example.invalid/test?token=synthetic', 'https://demo@example.invalid/', 'file:///note']) {
        assert.equal(externalURL(url), null);
    }
}

test('无元数据、YAML、空白文、无扩展名与旧个人页', noteMetadata);
test('默认标题保留编号、标点和文件名，只有显式标题可覆盖', filenameTitles);
test('未获准目录、草稿和敏感文本不得生成页面与旧链接', privacy);
test('项目明确公开且履历材料完整才收录', projectRequirements);
test('无效编码和元数据停止收录，正文分隔线保持原样', invalidMetadata);
test('未闭合的长元数据不能遗漏草稿标记', unfinishedFrontmatter);
test('同题文章、旧书签、迁移地址和路由冲突', routes);
test('本地资源区分大小写、特殊字符和越界路径', resourcePaths);
test('本地链接的查询参数不得吞掉小节定位', queryAndFragment);
test('外部资源不得携带内部地址或身份信息', remoteAddresses);
