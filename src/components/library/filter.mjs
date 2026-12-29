/* 仅包含笔记库筛选所需的公开字段，构建和前端共用匹配规则。 */

/******************************************************************************
- brief     : 按笔记库的推荐顺序提取可筛选字段
- param     : [in] notes - 已通过发布检查的笔记数组
              [in] guides - 本次可用的目录导读
- Return    : 公开标题与工程问题索引，不含摘要、正文或源文件路径
- Note      : 问题绑定答案所在的实际文章，隐藏的文章及小节不能进入索引
 ******************************************************************************/
export function libraryIndex(notes, guides = []) {
    const entries = [];
    const byUrl = new Map();
    for (const {title, listTitle, filename, directory, url} of notes) {
        const entry = {title: listTitle ?? title, directory, url};
        if (entry.title !== filename) entry.filename = filename;
        if (entry.title !== title && title !== filename) entry.alias = title;
        entries.push(entry);
        byUrl.set(url, entry);
    }
    for (const guide of guides) {
        for (const question of guide.questions) {
            const [url, id] = question.url.split('#');
            const entry = byUrl.get(url);
            if (!entry || !id) continue;
            entry.questions ??= [];
            entry.questions.push({label: question.label, id, source: guide.title});
        }
    }
    return entries;
}

/******************************************************************************
- brief     : 统一筛选文本的中英文字符宽度和大小写
- param     : [in] text - 输入词或索引字段
- Return    : 保留代码标点的规范文本
- Note      : None
 ******************************************************************************/
export function normalizeText(text) {
    return text.normalize('NFKC').toLowerCase();
}

/******************************************************************************
- brief     : 在选定目录及全部下级目录内匹配标题、文件名和路径
- param     : [in] entries - 公开的标题索引
              [in] directory - 不含尾斜杠的当前目录，空串表示全部
              [in] query - 输入的筛选文本
- Return    : 保持索引顺序的命中条目
- Note      : 多个词必须全部命中，不把 C++、C# 或括号按正则处理
 ******************************************************************************/
export function matchNotes(entries, directory, query) {
    const terms = normalizeText(query).trim().split(/\s+/u);
    const matches = [];
    for (const entry of entries) {
        if (directory && entry.directory !== directory && !entry.directory.startsWith(directory + '/')) continue;
        const haystack = normalizeText([
            entry.directory, entry.title, entry.alias, (entry.filename ?? entry.title) + '.md',
        ].join(' '));
        let matched = true;
        for (const term of terms) {
            if (!haystack.includes(term)) {
                matched = false;
                break;
            }
        }
        if (matched) matches.push(entry);
    }
    return matches;
}

/******************************************************************************
- brief     : 按问题文字和所在目录寻找直接可读的答案
- param     : [in] entries - 公开的标题与工程问题索引
              [in] directory - 当前目录，空串表示全部
              [in] query - 筛选词
- Return    : 问题标签、所属方向与精确的答案地址
- Note      : 至少一个词需直接命中问题，避免仅输入目录名时挤占整页
 ******************************************************************************/
export function matchQuestions(entries, directory, query) {
    const terms = normalizeText(query).trim().split(/\s+/u);
    const hits = [];
    if (!terms[0]) return hits;
    for (const entry of entries) {
        if (!entry.questions) continue;
        if (directory && entry.directory !== directory && !entry.directory.startsWith(directory + '/')) continue;
        for (const {label, id, source} of entry.questions) {
            const text = normalizeText(label);
            const path = normalizeText(entry.directory + ' ' + source);
            let matched = false;
            for (const term of terms) {
                if (text.includes(term)) matched = true;
                else if (!path.includes(term)) {
                    matched = false;
                    break;
                }
            }
            if (matched) hits.push({label, source, url: entry.url + '#' + id});
        }
    }
    return hits;
}
