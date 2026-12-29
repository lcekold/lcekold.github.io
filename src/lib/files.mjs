import {existsSync, readdirSync, lstatSync} from 'node:fs';

/******************************************************************************
- brief     : 按原始大小写枚举正文和资源，拒绝沿链接读取目录外的内容。
- param     : [in] folder - 项目内的内容根目录
              [in,out] files - 使用正斜杠的文件集合
- Return    : 包含下级目录的文件集合
- Note      : 未建立项目目录时允许返回空集合。
 ******************************************************************************/
export function collectFiles(folder, files = new Set()) {
  if (!existsSync(folder)) return files;
  if (lstatSync(folder).isSymbolicLink()) throw new Error('禁止目录链接 ' + folder);
  for (const item of readdirSync(folder, {withFileTypes: true})) {
    const path = folder + '/' + item.name;
    if (item.isSymbolicLink()) throw new Error('内容目录禁止使用符号链接 ' + path);
    if (item.isDirectory()) collectFiles(path, files);
    if (item.isFile()) files.add(path);
  }
  return files;
}
