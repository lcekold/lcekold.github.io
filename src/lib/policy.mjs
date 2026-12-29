import {createHash} from 'node:crypto';
import {parse} from 'yaml';

export const allowed = new Set([
  '编程语言', '工具', '工控', '计算机基础', '前端', '嵌入式与硬件', '视觉', 'Linux',
]);

/* 经逐项检查仍需核实的图片按内容标识隔离，文件改名不会使原图自动公开。 */
export const pendingMedia = new Set(['de83dce6489945a1c5e4']);

/* 工作文件、实验和项目单独审核，不能由所在的技术大类推定其公开许可。 */
const reviewPath = /(?:^|\/)(?:项目资料|项目实战|电源模块开发|实验室与项目|工作资料|待审|私有|内部资料|草稿|drafts?|private|_pdfimg)(?:\/|$)|(?:汇报|产品建议|稿子|验收\d*|研发部流程|冗余测试|开发完整流程|系统信息)\.md$/iu;
const credentials = /(?:github_pat_|gh[pousr]_|xox[bpasr]-)[\w-]{10,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|\bAKIA[A-Z\d]{16}\b|\bclient[_-]?secret\b|\bauthorization\s*:\s*bearer\s+\S+|(?:https?|ssh):\/\/[^\s/]+:[^\s/]+@/iu;
const settings = /(?:\b(?:[\w-]+[_-])?(?:ssid|password|passwd|pwd|secret|token|(?:api|app|access)[_-]?(?:key|secret))\b.{0,7}[:=]\s*[^*\s]{3,}|(?:密码|密钥)\s*[：:]\s*\S{3,})/iu;
const privateText = /(?:公司内部|保密资料|研发部流程|内部资料|客户名称\s*[:：]|联调记录|内部使用|本部门|[a-z]:[\\/]Users[\\/](?!public\b|Administrator\b|username\b)|\\\\192\.168\.|[\w.+-]+@[\w.-]+\.(?:cn|net|com)\b|(?<!\d)1[3456789]\d{9}(?!\d))/iu;

/******************************************************************************
- brief     : 检查笔记和附件的路径是否属于可处理范围。
- param     : [in] source - 使用正斜杠的仓库相对路径
- Return    : 符合允许目录和路径要求时为 true，其余为 false
- Note      : None
 ******************************************************************************/
export function permittedPath(source) {
  const [root, category] = source.split('/');
  if (/^blog\/工控\/CODESYS\/Codesys(?:配置文件|文件说明|自定义组件开发)\.md$/iu.test(source)) return false;
  if (/\/(?:Buildroot概述|03-Docker使用镜像)\.md$/u.test(source)) return false;
  if (source.includes('\\') || /(?:^|\/)\.{1,2}(?:\/|$)/u.test(source)) return false;
  if (reviewPath.test(source) || /(?:^|\/)\.(?:[^/]+\/|(?:git|env|github|cache)(?:\.|$))/iu.test(source)) return false;
  return root === 'img' || root === 'projects' || (root === 'blog' && allowed.has(category));
}

/******************************************************************************
- brief     : 在发布清单和构建产物中复查高风险凭据标记。
- param     : [in] text - 待检查的本地文本
- Return    : 命中高风险标记时为 true，否则为 false
- Note      : 检查结果不输出匹配的原文。
 ******************************************************************************/
export function containsCredential(text) {
  return credentials.test(text);
}

/******************************************************************************
- brief     : 识别需要人工处理的配置和个人资料，统一在渲染前排除。
- param     : [in] text - 包括原始元数据的笔记内容
- Return    : 需要复核时返回排除原因，否则返回空字符串
- Note      : None
 ******************************************************************************/
export function reviewText(text) {
  if (containsCredential(text) || settings.test(text)) return '配置或凭据待审';
  if (/(?:\]\(|src=["']|href=["'])(?:file:\/\/)?\/?[a-z]:[\\/]/iu.test(text)) return '本机文件路径待审';
  if (/XJ_PowerModule|XM-P60|实际抓包[\s\S]*(?:[a-f\d]{2}[:-]){5}[a-f\d]{2}/iu.test(text)) return '工作资料或设备标识待审';
  if (privateText.test(text)) return '个人或内部信息待审';
  return '';
}

/******************************************************************************
- brief     : 只在文件开头解析可选的 YAML，旧笔记没有元数据时保留完整正文。
- param     : [in] text - UTF-8 文本
              [in] source - 用于定位错误的相对路径
- Return    : 元数据与 Markdown 正文
- Note      : 带有疑似发布标记但元数据不完整时停止构建，防止草稿意外公开。
 ******************************************************************************/
export function splitFrontmatter(text, source) {
  const original = text.replace(/^\uFEFF/u, '');
  const raw = original.trimStart();
  const match = /^---[ \t]*\r?\n([\s\S]*?)^[ \t]*---[ \t]*\r?$(?:\n)?/mu.exec(raw);
  if (match?.index !== 0 || !/^[ \t]*(?:["']?[a-z][\w-]*["']?[ \t]*:|\{)/imu.test(match[1])) {
    if (/^---[ \t]*\r?\n[\s\S]*?\b(?:draft|public)["']?\s*:/iu.test(raw)) {
      throw new Error('请核对元数据分隔行 ' + source);
    }
    return {meta: {}, body: original};
  }
  let meta;
  try {
    meta = parse(match[1], {maxAliasCount: 0, logLevel: 'error'});
  } catch {
    throw new Error('无法解析 YAML ' + source);
  }
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) throw new Error('元数据格式错误 ' + source);
  for (const key of Object.keys(meta)) {
    if (/^(?:draft|public)$/iu.test(key.trim()) && key !== key.trim().toLowerCase()) {
      throw new Error('公开字段名称应使用 draft 或 public ' + source);
    }
  }
  for (const key of ['draft', 'public']) {
    if (key in meta && typeof meta[key] !== 'boolean') throw new Error('请使用布尔值 ' + key + ' ' + source);
  }
  for (const key of ['title', 'summary', 'slug', 'date', 'updated']) {
    if (key in meta && typeof meta[key] !== 'string') throw new Error('请使用文本 ' + key + ' ' + source);
  }
  if ('tags' in meta) {
    if (!Array.isArray(meta.tags)) throw new Error('标签应为列表 ' + source);
    for (const tag of meta.tags) if (typeof tag !== 'string') throw new Error('标签必须是文本 ' + source);
  }
  for (const key of ['date', 'updated']) {
    if (!(key in meta)) continue;
    const date = new Date(meta[key]);
    if (!/^\d{4}-\d{2}-\d{2}$/u.test(meta[key]) || !Number.isFinite(+date)
      || date.toISOString().slice(0, 10) !== meta[key]) throw new Error('日期应为 YYYY-MM-DD ' + source);
  }
  return {meta, body: raw.slice(match[0].length)};
}

/******************************************************************************
- brief     : 将完整相对路径或文件内容转换为跨系统一致的短标识。
- param     : [in] value - UTF-8 路径或资源字节
- Return    : 20 个十六进制字符
- Note      : None
 ******************************************************************************/
export function fingerprint(value) {
  return createHash('sha256').update(value).digest('hex').slice(0, 20);
}

/******************************************************************************
- brief     : 为文章分配稳定地址，并拒绝含路径分隔符或保留字的自定义地址。
- param     : [in] source - 完整路径
              [in] slug - 可选的编辑地址
- Return    : 合法静态地址标识
- Note      : 短标识碰撞由收录阶段统一检查。
 ******************************************************************************/
export function articleId(source, slug) {
  if (!slug) return 'n-' + fingerprint(source.normalize('NFC'));
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(slug) || slug.length > 96 || slug === 'browse') {
    throw new Error('笔记地址格式错误 ' + source);
  }
  return slug;
}
