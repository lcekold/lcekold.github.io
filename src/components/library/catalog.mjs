import { createHash } from 'node:crypto';

const PAGE_SIZE = 12;
const categoryOrder = ['工控', '嵌入式与硬件', 'Linux', '编程语言', '计算机基础', '工具', '前端', '视觉', '实验室与项目'];
const naturalOrder = new Intl.Collator('zh-CN', { numeric: true });

/******************************************************************************
- brief     : 为目录和页码生成固定的笔记库地址
- param     : [in] directory - 公开目录相对路径，不含 blog/，空串表示全部笔记
              [in] page      - 页码，从 1 开始
- Return    : 以斜杠结尾的站内地址
- Note      : 目录键保留原路径的大小写和标点差异，实际碰撞由建库阶段检查
 ******************************************************************************/
export function browseUrl(directory = '', page = 1) {
    if (!directory && page === 1) return '/notes/';
    const key = directory
        ? createHash('sha256').update(directory).digest('hex').slice(0, 16)
        : 'all';
    return '/notes/browse/' + key + '/' + (page > 1 ? page + '/' : '');
}

/******************************************************************************
- brief     : 收集有公开笔记的目录及其全部上级，供导航和站点地图使用
- param     : [in] notes - 已收录的笔记数组
- Return    : 从目录相对路径到目录首页地址的映射
- Note      : 不包含根目录或空目录
 ******************************************************************************/
export function directoryUrls(notes) {
    const urls = new Map();
    for (const note of notes) {
        let path = note.directory;
        while (path && !urls.has(path)) {
            urls.set(path, browseUrl(path));
            path = path.substring(0, path.lastIndexOf('/'));
        }
    }
    return urls;
}

/******************************************************************************
- brief     : 将原先的专题书签对应到本次构建实际存在的目录
- param     : [in] notes - 已收录的公开笔记
- Return    : 从旧地址到笔记库地址的映射
- Note      : 目录没有公开笔记时返回笔记库首页
 ******************************************************************************/
export function topicRedirects(notes) {
    const urls = directoryUrls(notes);
    return new Map([
        ['/topics/', browseUrl()],
        ['/topics/ethercat/', urls.get('工控/EtherCAT') ?? browseUrl()],
        ['/topics/freertos/', urls.get('嵌入式与硬件/FreeRTOS') ?? browseUrl()],
        ['/topics/firmware/', urls.get('嵌入式与硬件/Bootloader与固件升级') ?? browseUrl()],
    ]);
}

/******************************************************************************
- brief     : 按目录层级和文件名中的章节数字排列目录内的笔记
- param     : [in] left - 第一篇笔记
              [in] right - 第二篇笔记
- Return    : 负数表示左项在先，正数表示右项在先，零保持原顺序
- Note      : 父目录中直属文章先于子目录文章
 ******************************************************************************/
function compareNotes(left, right) {
    return naturalOrder.compare(left.directory, right.directory)
        || naturalOrder.compare(left.source, right.source);
}

/******************************************************************************
- brief     : 一级目录按导航顺序排列，其余目录按名称和数字自然排序
- param     : [in] left  - 待比较的目录节点
              [in] right - 待比较的另一目录节点
- Return    : 负数表示左项靠前，正数表示右项靠前，零表示相同顺序
- Note      : 新增的一级目录无需修改排序表即可显示
 ******************************************************************************/
function compareFolders(left, right) {
    const a = categoryOrder.indexOf(left.path);
    const b = categoryOrder.indexOf(right.path);
    if (a !== b) return (a < 0 ? Infinity : a) - (b < 0 ? Infinity : b);
    return naturalOrder.compare(left.name, right.name);
}

/******************************************************************************
- brief     : 逐级归类公开笔记，为每个目录生成分页数据
- param     : [in] notes - 由 getNotes 返回的有序公开笔记数组
- Return    : first 是笔记库首页，pages 是其余各页的 Astro 静态路径和属性
- Note      : 1. 根目录沿用精选顺序，其余目录包含全部后代笔记并按自然顺序排列
              2. 相同短键指向不同目录时中止生成，避免覆盖页面
 ******************************************************************************/
export function buildCatalog(notes) {
    const root = { path: '', name: '全部笔记', count: notes.length, children: [] };
    const folders = new Map([['', { node: root, items: notes }]]);
    const urls = new Set();

    for (const note of notes) {
        let parent = root;
        for (const name of (note.directory || note.category || '').split('/')) {
            if (!name) continue;
            const path = parent.path ? parent.path + '/' + name : name;
            if (!folders.has(path)) {
                const url = browseUrl(path);
                if (urls.has(url)) throw new Error('目录地址重复，请检查 ' + path);
                urls.add(url);
                const node = { path, name, count: 0, url, children: [] };
                parent.children.push(node);
                folders.set(path, { node, items: [] });
            }
            const folder = folders.get(path);
            folder.items.push(note);
            parent = folder.node;
            parent.count++;
        }
    }

    let first;
    const pages = [];
    for (const { node, items } of folders.values()) {
        node.children.sort(compareFolders);
        if (node !== root) items.sort(compareNotes);
        const pageCount = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
        for (let page = 1; page <= pageCount; page++) {
            const offset = (page - 1) * PAGE_SIZE;
            const props = {
                root, current: node, page, pageCount,
                notes: items.slice(offset, offset + PAGE_SIZE),
            };
            if (node === root && page === 1) {
                first = props;
            } else {
                const url = browseUrl(node.path, page);
                const key = url.slice('/notes/browse/'.length, -1);
                pages.push({ params: { key }, props });
            }
        }
    }
    return { first, pages };
}
