import assert from 'node:assert/strict';
import { test } from 'node:test';
import { browseUrl, buildCatalog } from '../../src/components/library/catalog.mjs';

/******************************************************************************
- brief     : 合成同一目录中标题相同但地址不同的有序笔记
- param     : [in] directory - 不含 blog/ 的完整目录
              [in] count     - 合成笔记篇数，非负整数
- Return    : 只含目录页展示数据的只读笔记数组
- Note      : 冻结输入，检测分页过程对原数据的修改
 ******************************************************************************/
function notesIn(directory, count) {
    const notes = [];
    for (let index = 1; index <= count; index++) {
        const source = 'blog/' + directory + '/笔记 ' + index + '.md';
        notes.push(Object.freeze({ source, title: '同一标题', directory, category: directory.split('/')[0] }));
    }
    return Object.freeze(notes);
}

/******************************************************************************
- brief     : 将生成的各页按静态地址索引，核对目录链接和实际路由一致
- param     : [in] catalog - 笔记库的首页和其余分页数据
- Return    : 按公开地址索引的页面数据
- Note      : 静态路由中不得出现目录原名中的保留字符或覆盖前一页
 ******************************************************************************/
function routesOf(catalog) {
    const pages = new Map([['/notes/', catalog.first]]);
    for (const { params, props } of catalog.pages) {
        assert.match(params.key, /^[a-z0-9-]+(?:\/[1-9]\d*)?$/u);
        const url = '/notes/browse/' + params.key + '/';
        assert.equal(browseUrl(props.current.path, props.page), url);
        assert.equal(pages.has(url), false, '重复页 ' + url);
        pages.set(url, props);
    }
    return pages;
}

/******************************************************************************
- brief     : 验证全站没有公开笔记时仍有可访问的首页
- param     : None
- Return    : None
- Note      : None
 ******************************************************************************/
function emptyLibrary() {
    const { first, pages } = buildCatalog([]);
    assert.equal(browseUrl(''), '/notes/');
    assert.equal(first.page, 1);
    assert.equal(first.pageCount, 1);
    assert.equal(first.root.count, 0);
    assert.deepEqual(first.root.children, []);
    assert.deepEqual(first.notes, []);
    assert.deepEqual(pages, []);
}

/******************************************************************************
- brief     : 验证整页和跨页边界，检查根目录及分类中相同标题的笔记都能访问
- param     : None
- Return    : None
- Note      : 首版每页最多 12 篇，整页不得多生成空白尾页
 ******************************************************************************/
function pagination() {
    for (const total of [1, 12, 13, 24, 25]) {
        const notes = notesIn('工控', total);
        const pages = routesOf(buildCatalog(notes));
        const count = Math.ceil(total / 12);
        assert.equal(pages.size, 2 * count);
        for (const path of ['', '工控']) {
            for (let number = 1; number <= count; number++) {
                const page = pages.get(browseUrl(path, number));
                assert.equal(page.pageCount, count);
                assert.equal(page.current.count, total);
                assert.deepEqual(page.notes, notes.slice((number - 1) * 12, number * 12));
            }
        }
    }
}

/******************************************************************************
- brief     : 检查父目录递归计数、相似路径分离、自然排序和一级导航顺序
- param     : None
- Return    : None
- Note      : 父目录包含子孙条目，子目录不吸收同名前缀的兄弟目录
 ******************************************************************************/
function directoryTree() {
    const deep = notesIn('工控/示例2/协议', 11);
    const direct = notesIn('工控/示例2', 2);
    const sibling = notesIn('工控/示例20', 3);
    const all = [
        ...notesIn('新分类', 1), ...notesIn('Linux', 4),
        ...sibling, ...direct, ...deep, ...notesIn('工控', 1),
    ];
    const pages = routesOf(buildCatalog(all));
    const { root } = pages.get('/notes/');
    assert.equal(root.count, 22);
    assert.equal(root.children.length, 3);
    const [industry, linux, other] = root.children;
    assert.deepEqual([industry.name, linux.name, other.name], ['工控', 'Linux', '新分类']);
    assert.equal(industry.count, 17);
    const [second, twentieth] = industry.children;
    assert.equal(second.name, '示例2');
    assert.equal(second.count, 13);
    assert.equal(second.url, browseUrl(second.path));
    assert.deepEqual(pages.get(second.url).notes, [...direct, ...deep.slice(0, 10)]);
    assert.deepEqual(pages.get(browseUrl(second.path, 2)).notes, deep.slice(10));
    assert.deepEqual(pages.get(second.children[0].url).notes, deep);
    assert.deepEqual(pages.get(twentieth.url).notes, sibling);
    assert.deepEqual(pages.get(other.url).notes, notesIn('新分类', 1));
}

/******************************************************************************
- brief     : 验证完整目录地址能区分大小写、标点和跨分类同名目录
- param     : None
- Return    : None
- Note      : 插入其他目录不得改变原有目录地址
 ******************************************************************************/
function stableDirectoryKeys() {
    const paths = ['编程语言/C', '编程语言/C++', '编程语言/c', '工具/C', '工控/A+B', '工控/A B', '工控/A#B'];
    const notes = [];
    for (const path of paths) notes.push(...notesIn(path, 1));
    const pages = routesOf(buildCatalog(notes));
    const expanded = routesOf(buildCatalog([...notesIn('前端', 1), ...notes]));
    const urls = new Set();
    for (const path of paths) {
        const url = browseUrl(path);
        urls.add(url);
        assert.equal(pages.get(url).current.path, path);
        assert.equal(expanded.get(url).current.path, path);
    }
    assert.equal(urls.size, paths.length);
}

test('笔记库没有公开文章时只生成首页', emptyLibrary);
test('首页和分类独立分页，跨页时保留全部同名笔记', pagination);
test('多级目录按路径归类，父子计数与排序一致', directoryTree);
test('分类地址区分完整路径、大小写和特殊字符', stableDirectoryKeys);
