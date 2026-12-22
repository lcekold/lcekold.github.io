# 主机与 Git 网站建立 SSH 连接

操作者为每台主机上的每个 Git 站点生成一把专用 `ed25519` 密钥，在 `~/.ssh/config` 中按 `Host` 分段指定 `IdentityFile` 与 `IdentitiesOnly yes`，再把公钥登记到对应站点账号，即可让 GitHub、GitLab、Gitee 与公司自建 GitLab 在同一台机器上互不干扰地推送和拉取。

| 项 | 内容 |
|---|---|
| 适用操作系统 | Windows 10 与 Windows 11；Linux 与 macOS 的差别只在路径写法 |
| 覆盖站点 | GitHub、GitLab 公共站点、自建 GitLab、Gitee |
| 验证情况 | Windows 11 上 GitHub 全流程实测通过；自建 GitLab 保持原有配置未改动；GitLab 公共站点与 Gitee 未做端到端实测，步骤按各站点官方文档与通用 `ssh` 行为编写 |
| 编写日期 | 2026-12-04 |

## 1 前置检查

操作者先在 PowerShell 中确认运行环境与现有密钥，避免新配置覆盖已有文件。

| 检查对象 | 命令 | 通过标准 |
|---|---|---|
| `ssh` 客户端 | `ssh -V` | 输出 `OpenSSH_for_Windows_x.x` 或更高版本，Windows 10 1809 以后自带 |
| `git` | `git --version` | 输出 `git version 2.x` |
| 密钥目录 | `Test-Path "$env:USERPROFILE\.ssh"` | 输出 `True`；输出 `False` 时执行 `New-Item -ItemType Directory "$env:USERPROFILE\.ssh"` |
| 已有密钥 | `Get-ChildItem "$env:USERPROFILE\.ssh"` | 记录现有文件名，后续生成新密钥时不得覆盖 |

## 2 配置结构

SSH 客户端按 `~/.ssh/config` 中的 `Host` 段选择密钥，同一站点对应一段，不同站点互不影响。

| 文件 | 作用 | 能否公开 |
|---|---|---|
| `~/.ssh/id_ed25519_<站点>` | 私钥，用于向站点证明身份 | 不能，任何情况下不复制、不上传 |
| `~/.ssh/id_ed25519_<站点>.pub` | 公钥，登记到站点账号 | 可以，公钥本身不含秘密 |
| `~/.ssh/config` | 主机名到密钥的对应关系 | 不能，内容含内网主机名与用户名 |
| `~/.ssh/known_hosts` | 首次连接时确认过的服务器指纹 | 不能，内容含服务器地址 |

操作者按站点命名密钥，命名保持一致便于排查，推荐命名：

| 站点 | 私钥文件名 | 公钥注释 |
|---|---|---|
| GitHub | `id_ed25519_github` | `github-<GitHub账号>` |
| GitLab 公共站点 | `id_ed25519_gitlab` | `gitlab-<GitLab账号>` |
| Gitee | `id_ed25519_gitee` | `gitee-<Gitee账号>` |
| 自建 GitLab | 沿用现有文件名，例如 `id_ed25519_gitlab_corp` | `gitlab-<工号或账号>` |

公钥注释只用于人工辨认，不参与认证，写错不影响连接。

目标站点不支持 `ed25519` 时，操作者改用 `-t rsa -b 4096` 生成同类密钥，文件名与配置写法不变。

## 3 生成站点专用密钥

操作者在 PowerShell 中逐条执行以下命令，每生成一把密钥都会要求输入口令。

```powershell
ssh-keygen -t ed25519 -C "github-<GitHub账号>"  -f "$env:USERPROFILE\.ssh\id_ed25519_github"
ssh-keygen -t ed25519 -C "gitlab-<GitLab账号>"  -f "$env:USERPROFILE\.ssh\id_ed25519_gitlab"
ssh-keygen -t ed25519 -C "gitee-<Gitee账号>"    -f "$env:USERPROFILE\.ssh\id_ed25519_gitee"
```

执行过程中出现三类提示，操作者按提示内容处理：

| 提示 | 处理 |
|---|---|
| `Enter passphrase (empty for no passphrase)` | 输入口令后回车，建议 12 位以上，输入过程不回显 |
| `Enter same passphrase again` | 再次输入同一口令 |
| `Enter file in which to save the key` | `-f` 参数未生效时才会出现，此时按 `Ctrl+C` 中止，重新整行粘贴命令，避免覆盖默认密钥 |

生成完成后操作者核对文件与指纹。

```powershell
Get-ChildItem "$env:USERPROFILE\.ssh\id_ed25519_*"
ssh-keygen -lf "$env:USERPROFILE\.ssh\id_ed25519_github.pub"
```

预期结果为每个站点一对文件，公钥指纹形如 `256 SHA256:xxxxxxxx github-<账号> (ED25519)`。

## 4 编写 `~/.ssh/config`

操作者先备份现有配置，再在文件末尾追加站点分段。文件编码必须为 ASCII 或 UTF-8 无 BOM，带 BOM 时 `ssh` 会报 `Bad configuration option`。

完整示例，操作者按实际主机名与账号替换尖括号内容：

```sshconfig
Host github.com
  HostName github.com
  User git
  IdentityFile ~/.ssh/id_ed25519_github
  IdentitiesOnly yes
  PreferredAuthentications publickey

Host gitlab.com
  HostName gitlab.com
  User git
  IdentityFile ~/.ssh/id_ed25519_gitlab
  IdentitiesOnly yes
  PreferredAuthentications publickey

Host gitee.com
  HostName gitee.com
  User git
  IdentityFile ~/.ssh/id_ed25519_gitee
  IdentitiesOnly yes
  PreferredAuthentications publickey

Host git.example.com
  HostName git.example.com
  User git
  IdentityFile ~/.ssh/id_ed25519_gitlab_corp
  IdentitiesOnly yes
  PreferredAuthentications publickey
```

各指令的作用：

| 指令 | 作用 |
|---|---|
| `Host` | 该段的匹配名，`git@github.com` 这类地址按此名字选中该段 |
| `HostName` | 实际连接的主机名，`Host` 与 `HostName` 不同时用别名访问站点 |
| `User` | SSH 登录名，Git 站点统一为 `git` |
| `IdentityFile` | 该站点使用的私钥，路径用 `~/.ssh/` 形式 |
| `IdentitiesOnly yes` | 只提供本段指定的密钥，避免把其它站点的密钥提供给当前站点 |
| `PreferredAuthentications publickey` | 只使用公钥认证，跳过密码询问 |

操作者用以下命令追加配置，命令会先备份并按 ASCII 写入。

```powershell
$config = "$env:USERPROFILE\.ssh\config"
Copy-Item $config "$config.bak.$(Get-Date -Format yyyyMMddHHmmss)" -Force
$block = @"
Host github.com
  HostName github.com
  User git
  IdentityFile ~/.ssh/id_ed25519_github
  IdentitiesOnly yes
  PreferredAuthentications publickey
"@
Add-Content -Path $config -Value ("`r`n" + $block) -Encoding ascii
```

操作者核对配置是否被 `ssh` 正确解析。

```powershell
ssh -G github.com | Select-String -Pattern '^(hostname|user|port|identityfile|identitiesonly)\b'
```

预期输出包含 `hostname github.com`、`user git`、`identityfile ~/.ssh/id_ed25519_github`、`identitiesonly yes`。

同一站点需要配置多个账号时，操作者用别名分段区分，`git remote` 地址也改用别名。例如 `Host github-work` 对应 `HostName github.com`，远程地址写成 `git@github-work:<账号>/<仓库>.git`。

## 5 把公钥登记到站点账号

操作者复制对应站点的公钥，粘贴到站点账号的 SSH 公钥页面。

```powershell
Get-Content "$env:USERPROFILE\.ssh\id_ed25519_github.pub"
```

| 站点 | 页面入口 | 公钥类型 | 备注 |
|---|---|---|---|
| GitHub | `Settings → SSH and GPG keys → New SSH key` | `Authentication Key` | 同一账号不能重复添加同一把公钥 |
| GitLab 公共站点 | `Preferences → SSH Keys` | `Authentication & Signing` 或 `Authentication` | 可设置过期时间，过期后连接失败 |
| 自建 GitLab | `Preferences → SSH Keys` | 同上 | 页面路径随版本略有差异，按站点实际界面操作 |
| Gitee | `设置 → SSH 公钥`，页面地址 `https://gitee.com/profile/sshkeys` | 公钥 | 支持一次粘贴多条公钥 |

Git 站点还提供仓库级的 Deploy Key，操作者不要把它与账号级公钥混用。

| 密钥类型 | 归属 | 权限范围 | 适用场景 |
|---|---|---|---|
| 账号级 SSH 公钥 | 账号 | 该账号可见的全部仓库 | 本机日常开发 |
| Deploy Key | 单个仓库 | 默认只读，需手动开启写权限 | 部署服务器、CI 拉取代码 |

GitHub 公布的服务器公钥指纹，操作者在首次连接时核对。数据取自 `https://api.github.com/meta`，2026-12-04 核对。

| 算法 | SHA256 指纹 |
|---|---|
| ED25519 | `+DiY3wvvV6TuJJhbpZisF/zLDA0zPMSvHdkr4UvCOqU` |
| ECDSA | `p2QAMXNIC1TJYWeIOttrVc98/R1BUFWu3/LiyKgUfQM` |
| RSA | `uNiVztksCsDhcc0u9e8BujQXVUpKZIDTMczCvj3tD2s` |

GitLab 与 Gitee 的服务器指纹以各站点官方帮助页面公布值为准，操作者用以下命令打印服务器实际提供的指纹后比对。

```powershell
ssh-keyscan -t ed25519,ecdsa gitee.com 2>$null | ssh-keygen -lf -
```

## 6 验证连接

操作者在 PowerShell 中逐个执行测试命令。GitHub 与 Gitee 认证成功后通常返回退出码 `1`，命令返回非零不代表失败，判断依据是输出内容。

| 站点 | 测试命令 | 成功判据 | 退出码 |
|---|---|---|---|
| GitHub | `ssh -T git@github.com` | 输出包含 `Hi <GitHub账号>! You've successfully authenticated` | 通常 `1` |
| GitLab 公共站点 | `ssh -T git@gitlab.com` | 输出包含 `Welcome to GitLab, @<账号>` | 通常 `0` |
| 自建 GitLab | `ssh -T git@git.example.com` | 输出包含 `Welcome to GitLab` 或站点欢迎语含账号名 | 通常 `0` |
| Gitee | `ssh -T git@gitee.com` | 输出包含 `Hi <Gitee账号>!` 与认证成功说明 | 通常 `1` |

首次连接时操作者会看到主机指纹确认提示，确认指纹与站点公布值一致后输入 `yes`。公司网络通过代理访问外网站点时，主机名可能被解析为内网代理地址，例如 `198.18.0.x`；只要指纹与站点公布值一致，连接仍然有效。

认证失败时操作者用详细模式定位，在输出中查找 `Offering public key` 与 `Authentications that can continue` 两处信息。

```powershell
ssh -vT git@github.com
```

## 7 多站点共存的约束

| 约束 | 原因 | 检查方法 |
|---|---|---|
| 每个站点使用独立密钥 | 单一密钥泄露会同时影响全部站点，且站点间无法单独吊销 | `Get-ChildItem "$env:USERPROFILE\.ssh"` 核对文件数量与站点数量一致 |
| 每段配置写 `IdentitiesOnly yes` | 不写时 `ssh` 会把默认密钥与其它密钥依次提供给站点，可能触发站点安全限制或泄露无关公钥 | `ssh -G <主机名>` 输出包含 `identitiesonly yes` |
| 公司站点配置保持原样 | 追加外部站点分段时改错缩进或加密类型会导致原有连接失效 | `ssh -G <公司GitLab主机名>` 输出仍指向原私钥文件 |
| 私钥设置口令 | 私钥文件泄露后无口令即可直接使用 | 生成密钥时口令非空；`ssh-keygen -y -f <私钥>` 会要求输入口令 |
| 提交身份与站点账号匹配 | 提交记录的作者邮箱未在账号中验证时，站点页面不显示账号头像与链接 | 站点账号设置页确认邮箱已验证 |

口令每次连接都输入会影响效率，操作者用 Windows 的 `ssh-agent` 服务缓存口令。设置服务自动启动需要管理员权限，`ssh-add` 每次加载密钥后输入一次口令。

```powershell
Get-Service ssh-agent | Set-Service -StartupType Automatic
Start-Service ssh-agent
ssh-add "$env:USERPROFILE\.ssh\id_ed25519_github"
ssh-add -l
```

## 8 常见问题

| 现象 | 原因 | 处理 |
|---|---|---|
| `Permission denied (publickey)` | 公钥未登记到当前账号，或 `IdentityFile` 路径错误，或私钥口令未输入 | 用 `ssh -vT <主机名>` 查看实际提供的密钥；核对站点公钥页面中的指纹 |
| `UNPROTECTED PRIVATE KEY FILE` | Windows 上私钥文件权限包含其他普通用户 | `icacls "$env:USERPROFILE\.ssh\id_ed25519_github" /inheritance:r /grant:r "$($env:USERNAME):(R)"` |
| `Bad configuration option` 或 `no such identity` | `config` 带 UTF-8 BOM，或 `IdentityFile` 写成 Windows 绝对路径 | 用 `-Encoding ascii` 重写对应分段，路径改为 `~/.ssh/<文件名>` |
| `Connection timed out` | 网络封锁 22 端口 | GitHub 改用 `ssh.github.com` 与 `Port 443`；GitLab 公共站点改用 `altssh.gitlab.com` 与 `Port 443`；Gitee 官方帮助仅提供 22 端口，改用 HTTPS 方式 |
| `WARNING: REMOTE HOST IDENTIFICATION HAS CHANGED` | 站点更换服务器密钥，或公司网络代理替换了主机密钥 | 先与站点公布指纹比对，确认属于站点变更后再执行 `ssh-keygen -R <主机名>` |
| `ssh -T` 返回非零退出码但输出含账号名 | GitHub 与 Gitee 不提供 shell，认证成功后主动断开 | 按输出判断成功，忽略退出码 |
| 推送被拒并提示邮箱暴露 | 站点开启了禁止暴露私人邮箱的推送策略 | 改用站点提供的 `noreply` 地址作为提交邮箱 |
| 提交记录未关联账号 | 提交邮箱未在站点账号中验证 | 在站点邮箱设置中添加并验证该地址，历史提交自动关联 |

22 端口不可用时，操作者把该站点分段改为 443 端口形式，GitHub 与 GitLab 公共站点的写法：

```sshconfig
Host github.com
  HostName ssh.github.com
  Port 443
  User git
  IdentityFile ~/.ssh/id_ed25519_github
  IdentitiesOnly yes

Host gitlab.com
  HostName altssh.gitlab.com
  Port 443
  User git
  IdentityFile ~/.ssh/id_ed25519_gitlab
  IdentitiesOnly yes
```

## 9 公司网络与合规边界

操作者在公司设备上配置外部站点时，执行以下约束，避免个人配置影响公司仓库与信息安全。

| 禁止事项 | 原因 |
|---|---|
| 把公司 GitLab 私钥配置成外部站点的 `IdentityFile` | 公司密钥会向外部站点提供认证材料，属于密钥外泄 |
| 把公司密钥复制到个人设备或公开仓库 | 密钥一旦离开受控设备即视为泄露，需要立即吊销 |
| 在公开仓库的提交中使用公司邮箱 | 公开提交记录会暴露公司域名与个人工号 |
| 在公开仓库上传带公司水印或业务数据的截图 | 截图会随仓库被搜索引擎与第三方抓取 |

## 10 配置完成检查清单

| 检查项 | 命令 | 通过标准 |
|---|---|---|
| 各站点配置解析正确 | `ssh -G <主机名>` | `identityfile` 指向该站点专用私钥，`identitiesonly yes` 存在 |
| 各站点认证成功 | `ssh -T git@<主机名>` | 输出含账号名 |
| 原有公司连接未受影响 | `ssh -G <公司GitLab主机名>` | 仍指向原私钥文件 |
| 实际推送可用 | 在仓库中执行 `git push` | 首次推送提示输入口令后成功，无 `Permission denied` |
| 提交身份正确 | `git log -1 --format='%an <%ae>'` | 显示计划使用的显示名与邮箱 |
