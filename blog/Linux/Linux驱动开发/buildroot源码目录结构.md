Buildroot 的目录结构分为**源码工程目录**（固定存在，管理配置、软件包和板级文件）和**编译输出目录**（执行编译后自动生成）。

### 一、核心源码目录

| 目录 | 作用与核心内容 |
| --- | --- |
| **`configs/`** | **板级默认配置文件（`*_defconfig`）**。飞凌 SDK 中针对 OK3572-C 定制的 Buildroot 根文件系统配置就存放在这里，执行 `make <名称>_defconfig` 时会加载对应文件。 |
| **`package/`** | **软件包编译规则库（上千个开源软件）**。每个子目录对应一个软件包（如 `busybox/`、`igh-ethercat/`、`openssh/`），里面只有 `Config.in`（菜单选项）和 `<包名>.mk`（下载地址、依赖关系与编译安装脚本），**不包含软件源码本身**。 |
| **`board/`** | **厂商与开发板专属文件**。按厂商分类存放，通常包含：**文件系统覆盖层（`rootfs_overlay/`）**、镜像打包后处理脚本（`post-build.sh`、`post-image.sh`）以及分区表配置。 |
| **`system/`** | **根文件系统基础骨架（`skeleton/`）**。定义了最终系统的基础目录层级（`/bin`、`/etc`、`/usr` 等）以及默认 init 进程（BusyBox init 或 systemd）的初始化脚本。 |
| **`toolchain/`** | **交叉编译工具链规则**。控制是使用 Buildroot 现编工具链，还是导入外部现成的交叉编译器（瑞芯微/飞凌 SDK 多采用配置外部工具链或预编译工具链的方式）。 |
| **`fs/`** | **根文件系统镜像打包脚本**。负责将最终制作好的文件系统目录打包成 `ext4`、`squashfs`、`ubifs` 或 `tar` 等格式（最终生成 `rootfs.ext4` / `rootfs.img`）。 |
| **`boot/` & `linux/**` | 分别用于管理 U-Boot 和 Linux 内核的构建配置。*(注：在飞凌 SDK 中，内核与 U-Boot 通常由外层 `build.sh` 独立编译，因此 Buildroot 里的这两项一般处于关闭状态。)* |
| **`support/`** | **构建辅助脚本与补丁工具**。包含 `kconfig/`（支撑 `make menuconfig` 界面）、脚本工具及下载地址检查工具。 |
| **`docs/`** | 官方文档源码，涵盖添加自定义软件包、使用 Overlay 及制作外部树（`BR2_EXTERNAL`）的完整手册。 |

---

### 二、下载与编译输出目录（运行后生成）

| 目录 | 作用与核心内容 |
| --- | --- |
| **`dl/`** | **源码包下载缓存池**。编译过程中从网络拉取的所有开源软件压缩包（`.tar.gz` / `.tar.xz`）都会缓存在这里。首次编完后建议备份该目录，后续重编无需重复联网下载。 |
| **`output/`** | **所有编译产物的输出根目录**（当指定 `O=xxx` 时也会生成在对应路径下），内部包含 4 个核心子目录：<br>

<br>• **`output/build/`**：各个软件包解压并实际执行编译的工作区。<br>

<br>• **`output/host/`**：宿主机工具链目录。交叉编译器（`bin/aarch64-buildroot-linux-gnu-gcc`）及交叉编译所需的库、头文件（`aarch64-buildroot-linux-gnu/sysroot/`）都在这里。<br>

<br>• **`output/target/`**：**未来开发板上的根目录（`/`）雏形**。所有选中的软件安装文件以及 `overlay` 里的文件都会汇总到这里。<br>

<br>• **`output/images/`**：**最终生成的烧录镜像**（如 `rootfs.ext4`、`rootfs.tar`），外层 SDK 脚本打包 `update.img` 时就是从这里抓取根文件系统镜像。 |

---

### 结合你集成 IgH EtherCAT 的实用定位

在飞凌 OK3572-C 的 Buildroot 中部署自定义驱动和工具时，最常打交道的是三个位置：

1. **放预编译好的 IgH 文件**：找到 `configs/` 下对应板子配置里 `BR2_ROOTFS_OVERLAY` 指向的目录（通常在 `board/rockchip/` 或 `board/forlinx/` 下），把交叉编译出的 `ethercat` 工具、`libethercat.so`、`.ko` 模块和配置文件按目标路径放进去，重新打包即可。
2. **用自己的应用源码链接 `libethercat.so**`：交叉编译用户态控制程序时，需要把头文件和库路径指向 `output/host/aarch64-buildroot-linux-gnu/sysroot/`。
3. **直接检查打包前的文件是否到位**：重新构建 rootfs 后，不用先烧录，直接去 `output/target/` 下查看对应的 `/usr/bin/ethercat` 和 `/lib/modules/` 是否已经正确生成。