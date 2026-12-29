import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {
  cpSync, existsSync, mkdirSync, mkdtempDisposableSync, readFileSync, realpathSync, renameSync, writeFileSync,
} from 'node:fs';
import {dirname, join, resolve, sep} from 'node:path';
import {parseHTML} from 'linkedom';
import sharp from 'sharp';
import {collectFiles} from '../src/lib/files.mjs';
import {fingerprint} from '../src/lib/policy.mjs';

const root = realpathSync('.');
const staging = resolve(root, '.cache');
mkdirSync(staging, {recursive:true});
assert.equal(realpathSync(staging), staging);
using temporary = mkdtempDisposableSync(join(staging, 'rehearsal-'));
const sandbox = realpathSync(temporary.path);
assert.equal(dirname(sandbox), staging);
const results = [];

/******************************************************************************
- brief     : 只在为本次演练创建的临时目录下生成输入和输出文件。
- param     : [in] path - 测试输入的相对路径
- Return    : 隔离目录下的绝对路径
- Note      : 拒绝越过临时工作区的路径。
 ******************************************************************************/
function isolated(path) {
  const dest = resolve(sandbox, path);
  assert.ok(dest.startsWith(sandbox + sep));
  return dest;
}

/******************************************************************************
- brief     : 写入虚构的测试材料，避免影响作者原有的笔记。
- param     : [in] file - 隔离目录中的相对路径
              [in] value - 测试数据
- Return    : None
- Note      : None
 ******************************************************************************/
function fixture(file, value) {
  const dest = isolated(file);
  mkdirSync(dirname(dest), {recursive:true});
  writeFileSync(dest, value);
}

/******************************************************************************
- brief     : 在隔离目录调用与正式构建相同的入口，验证退出状态和失败原因。
- param     : [in] mode - npm 脚本名称
              [in] expected - 预期出现的错误片段，空串表示应当成功
- Return    : None
- Note      : 异常输出只包含合成测试数据，不公开浏览器或生产日志。
 ******************************************************************************/
function run(mode, expected = '') {
  const outcome = spawnSync(process.execPath, [process.env.npm_execpath, 'run', mode], {
    cwd:sandbox, encoding:'utf8', env:{...process.env, ASTRO_TELEMETRY_DISABLED:'1', NO_COLOR:'1'},
    windowsHide:true, timeout:180000,
  });
  if (outcome.error) throw outcome.error;
  const log = outcome.stdout + outcome.stderr;
  if (expected) {
    assert.notEqual(outcome.status, 0, '未能拦截 ' + expected);
    assert.ok(log.includes(expected), log.slice(-900));
  } else {
    assert.equal(outcome.status, 0, log.slice(-1000));
  }
}

/******************************************************************************
- brief     : 读取演练构建生成的 JSON 描述文件。
- param     : [in] file - 隔离目录下的路径
- Return    : 已解析的 JSON
- Note      : None
 ******************************************************************************/
function data(file) {
  return JSON.parse(readFileSync(isolated(file), 'utf8'));
}

/******************************************************************************
- brief     : 记录成功页面和每个附件的指纹，用于证明回退后结果一致。
- param     : [in] folder - 隔离环境的产物路径
- Return    : 由相对路径和内容指纹组成的对象
- Note      : None
 ******************************************************************************/
function manifest(folder) {
  const path = isolated(folder);
  const state = {};
  for (const file of collectFiles(path)) state[file.slice(path.length + 1)] = fingerprint(readFileSync(file));
  return state;
}

/******************************************************************************
- brief     : 保存每步确认通过的场景。
- param     : [in] name - 验收场景
- Return    : None
- Note      : None
 ******************************************************************************/
function passed(name) {
  results.push(name);
  console.log('通过 · ' + name);
}

for (const name of ['package.json','astro.config.mjs','pagefind.yml','src','scripts/prepare.mjs','scripts/verify.mjs']) {
  cpSync(name, isolated(name), {recursive:true});
}
const folder = 'blog/嵌入式与硬件/通信协议/';
const note = folder + '01-串口抓包.md';
const project = [
  '---', 'public: true', 'title: 仅在隔离环境使用的合成样本', 'summary: 测试案例显示逻辑',
  'role: 整理串口记录', 'decision: 采用逐帧比对', 'result: 两帧顺序一致',
  'evidence: 示例串口记录', '---', '# 公开性测试', '示例中没有真实设备和客户信息。',
].join('\n');
const example = '# 串口抓包时如何识别一帧数据\n\n![串口数据帧的起止位置](./uart.png)\n';
const image = await sharp({create:{width:32,height:16,channels:3,background:'#106bbb'}}).png().toBuffer();
const hidden = await sharp({create:{width:41,height:18,channels:3,background:'#443322'}}).png().toBuffer();
fixture(note, example);
fixture(folder + 'uart.png', image);
fixture(folder + '待查.md', '---\ndraft: true\n---\n# secret-draft-only\n![未公开](./draft.png)');
fixture(folder + 'draft.png', hidden);
fixture('projects/approved.md', project);
fixture('projects/unpublished.md', project.replace('public: true', 'public: false'));
run('build');
const notes = data('.cache/notes.json');
assert.equal(notes.length, 1);
assert.equal(notes[0].title, '01-串口抓包');
const {document} = parseHTML(readFileSync(isolated('dist' + notes[0].url + 'index.html'), 'utf8'));
assert.equal(document.querySelector('article h1').textContent, '01-串口抓包');
assert.ok(document.querySelector('.reader-content h2').textContent.startsWith('串口抓包时如何识别一帧数据'));
assert.equal(data('dist/pagefind/pagefind-entry.json').languages['zh-cn'].page_count, 1);
assert.ok(readFileSync(isolated('dist/notes/index.html'), 'utf8').includes(notes[0].title));
assert.ok(existsSync(isolated('dist/media/' + fingerprint(image) + '.png')));
passed('无元数据新笔记及相对配图自动进入静态正文、目录和检索索引');
const index = data('dist/library.json');
assert.equal(index.length, 1);
assert.equal(index[0].url, notes[0].url);
assert.equal(index[0].title, '01-串口抓包');
assert.equal(index[0].filename, undefined);
assert.deepEqual(data('.cache/guides.json'), []);
for (const path of ['topics/', 'topics/ethercat/', 'topics/freertos/', 'topics/firmware/']) {
  const redirect = readFileSync(isolated('dist/' + path + 'index.html'), 'utf8');
  assert.ok(redirect.includes('content="0;url=/notes/"') && redirect.includes('href="/notes/"'));
}
passed('无导读时只展示真实目录，旧专题书签都可返回笔记库');
assert.equal(Object.keys(data('dist/legacy.json')).length,1);
assert.ok(!existsSync(isolated('dist/media/' + fingerprint(hidden) + '.png')));
for (const file of collectFiles(isolated('dist'))) {
  if (/\.(?:html|xml|json)$/u.test(file)) assert.ok(!readFileSync(file,'utf8').includes('secret-draft-only'));
}
passed('草稿和独有配图不进入网页、搜索、旧入口或站点地图');
const projects = Object.values(data('.cache/projects.json'));
assert.equal(projects.length,1);
const url = projects[0].url;
assert.ok(readFileSync(isolated('dist/index.html'),'utf8').includes(url));
assert.ok(readFileSync(isolated('dist/about/print/index.html'),'utf8').includes(projects[0].role));
assert.ok(readFileSync(isolated('dist' + url + 'index.html'),'utf8').includes(projects[0].evidence));
passed('只有明确允许公开、资料完整的合成项目进入首页、简历和详情');
const checked = manifest('dist');
cpSync(isolated('dist'), isolated('last-good'), {recursive:true});
fixture('dist/pagefind/private.md', '意外混入的合成文件');
run('verify', '发布目录存在未许可');
passed('索引目录混入普通原稿时拒绝发布');
fixture(note, example + '\n![未授权的附件](../../../projects/proof.png)');
fixture('projects/proof.png', hidden);
run('prepareSite', '配图缺失或未授权');
passed('普通笔记不能带出项目的独有附件');
fixture(note, example.replace('uart.png', 'absent.png'));
run('prepareSite', '配图缺失或未授权');
passed('缺图中止构建');
const duplicate = '---\nslug: duplicated\n---\n' + example;
fixture(note,duplicate);
fixture(folder + '另一个标题.md',duplicate);
run('prepareSite', '地址冲突');
passed('重复地址中止构建');
fixture('dist/index.html', '模拟失败后的残缺首页');
fixture('dist/unexpected.html', '多余文件');
assert.notDeepEqual(manifest('dist'), checked);
renameSync(isolated('dist'), isolated('failed-build'));
assert.ok(!existsSync(isolated('dist')));
cpSync(isolated('last-good'), isolated('dist'), {recursive:true});
assert.deepEqual(manifest('dist'),checked);
passed('按文件指纹比对恢复后的上一份合格静态产物');
mkdirSync('reports', {recursive:true});
writeFileSync('reports/rehearsal.json',JSON.stringify({results,files:Object.keys(checked).length},null,2) + '\n');
