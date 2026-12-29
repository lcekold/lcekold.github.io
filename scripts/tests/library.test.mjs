import assert from 'node:assert/strict';
import { test } from 'node:test';
import { browseUrl, buildCatalog, directoryUrls, topicRedirects } from '../../src/components/library/catalog.mjs';
import { libraryIndex, matchNotes, matchQuestions } from '../../src/components/library/filter.mjs';
import { buildGuides, guideFor } from '../../src/lib/guides.mjs';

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

/******************************************************************************
- brief     : 检查精选笔记仅置顶在首页，进入目录时遵循章节数字顺序
- param     : None
- Return    : None
- Note      : 父级内的同名子目录也不得打乱输入顺序
 ******************************************************************************/
function chapterOrder() {
    const directory = '工控/EtherCAT';
    const sequence = notesIn(directory, 12);
    const selected = [sequence[11], ...sequence.slice(0, 11)];
    const pages = routesOf(buildCatalog(Object.freeze(selected)));
    assert.deepEqual(pages.get('/notes/').notes, selected);
    assert.deepEqual(pages.get(browseUrl(directory)).notes, sequence);
}

/******************************************************************************
- brief     : 检查旧专题书签在不同公开范围下的目标，与目录树保持一致
- param     : None
- Return    : None
- Note      : None
 ******************************************************************************/
function legacyFolders() {
    const nested = notesIn('工控/EtherCAT/冗余', 1);
    const dirs = directoryUrls(nested);
    assert.equal(dirs.size, 3);
    assert.equal(dirs.get('工控'), browseUrl('工控'));
    const paths = topicRedirects(nested);
    assert.equal(paths.size, 4);
    assert.equal(paths.get('/topics/'), '/notes/');
    assert.equal(paths.get('/topics/ethercat/'), browseUrl('工控/EtherCAT'));
    assert.equal(paths.get('/topics/freertos/'), '/notes/');
    assert.equal(paths.get('/topics/firmware/'), '/notes/');
    for (const value of topicRedirects([]).values()) assert.equal(value, '/notes/');
}

/******************************************************************************
- brief     : 仅为本次公开且拥有所需小节的文章生成路线和问题
- param     : None
- Return    : None
- Note      : 缺失、重复、转为草稿的小节或文章均不可错链到另一篇
 ******************************************************************************/
function publicGuides() {
    const directory = '编程语言/C';
    const first = {directory, filename: '起点', slug: 'a', url: '/notes/a/'};
    const second = {directory: directory + '/内存', filename: '示例', slug: 'b', url: '/notes/b/'};
    const other = {...second, directory: '编程语言/C++/内存', slug: 'c', url: '/notes/c/'};
    const step = ['函数调用', '内存/示例', '函数栈'];
    const plans = [{
        directory, title: 'C 语言', icon: 'code',
        routes: [['入门', [['内存', '起点'], step]], ['缺文', [step, ['待审', '未公开']]]],
        questions: [['栈是什么？', '内存/示例', '函数栈'], ['旧小节？', '起点', '已删除'], ['缺少小节？', '起点']],
    }];
    const heading = {text: '函数栈', id: '测试#1 + 栈'};
    const sections = new Map([['b', [heading]], ['c', [heading]]]);
    const guides = buildGuides(plans, [first, second, other], sections);
    assert.equal(guides.length, 1);
    assert.equal(guides[0].routes.length, 1);
    assert.equal(guides[0].questions.length, 1);
    const target = second.url + '#' + encodeURIComponent(heading.id);
    const index = libraryIndex([{...second, title: '示例'}], guides);
    assert.equal(matchQuestions(index, directory, 'C 语言 栈')[0].url, target);
    assert.deepEqual(matchQuestions(index, directory, '编程语言'), []);
    assert.deepEqual(matchQuestions(index, other.directory, '栈'), []);
    assert.deepEqual(matchQuestions(libraryIndex([], guides), '', '栈'), []);
    assert.equal(guides[0].routes[0].steps[1].url, target);
    assert.equal(guides[0].questions[0].url, target);
    assert.equal(guideFor(second.directory, guides).url, browseUrl(directory));
    assert.equal(guideFor(other.directory, guides), undefined);
    assert.deepEqual(buildGuides(plans, [first, other], sections), []);
    assert.deepEqual(buildGuides(plans, [first, second], new Map()), []);
    sections.get('b').push({...heading, id: 'duplicate'});
    assert.deepEqual(buildGuides(plans, [first, second], sections), []);
}

/******************************************************************************
- brief     : 核验筛选范围、文本标点、文件名、标题别名和最小字段集合
- param     : None
- Return    : None
- Note      : 曾经作为首页推荐的文章也须能按原文件名找到
 ******************************************************************************/
function scopedFilter() {
    const directory = '编程语言/C';
    const entry = {title: '基础', filename: '01-原名', listTitle: '基础 · 入门', directory,
        url: '/notes/first/', source: 'blog/编程语言/C/01-原名.md', summary: '不进入索引', body: '不进入索引'};
    const index = libraryIndex([
        entry,
        {directory: directory + '/指针', title: '*p++ 与 (*p)++', filename: '示例', url: '/notes/ptr/'},
        {directory: directory + '++', title: 'C++ 多文件', filename: '编译示例', url: '/notes/cpp/'},
        {directory: '工控/协议', title: 'MQTT发布#', filename: 'MQTT发布#', url: '/notes/mqtt/'},
    ]);
    assert.deepEqual(index[0], {title: entry.listTitle, alias: entry.title, directory, filename: entry.filename, url: entry.url});
    assert.deepEqual(index[3], {title: 'MQTT发布#', directory: '工控/协议', url: '/notes/mqtt/'});
    assert.deepEqual(matchNotes(index, directory, '原名.md'), [index[0]]);
    assert.deepEqual(matchNotes(index, directory, '指针 (*P)++'), [index[1]]);
    assert.deepEqual(matchNotes(index, directory, '示例'), [index[1]]);
    assert.deepEqual(matchNotes(index, directory, 'C++'), []);
    assert.deepEqual(matchNotes(index, '', 'Ｃ＋＋ 多文件'), [index[2]]);
    assert.deepEqual(matchNotes(index, '', 'mqtt发布#'), [index[3]]);
    assert.deepEqual(matchNotes(index, '', '不进入索引'), []);
    assert.deepEqual(matchNotes(index, '', '[.*'), []);
}

test('根目录保留选读，目录按章节数字排列', chapterOrder);
test('旧入口只跳转到仍有公开文章的目录', legacyFolders);
test('学习路线和工程问题只引用明确可访问的正文锚点', publicGuides);
test('笔记筛选覆盖子目录并按字面匹配标点和原文件名', scopedFilter);
