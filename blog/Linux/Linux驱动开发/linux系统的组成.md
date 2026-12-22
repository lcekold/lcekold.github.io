# 一、linux系统的组成

一个完整的嵌入式 Linux 系统，从芯片上电到跑起你的控制程序，自底向上严格由 **4 个核心部分**组成。把它们直接对应到你正在看的 `OK3572-linux-source` 目录和烧录镜像中，结构非常清晰：

### 1. Bootloader（引导加载程序）

* **它的作用**：芯片刚上电时，内存（DDR）还没初始化，操作系统也还没加载。Bootloader 是第一段运行的代码，负责初始化时钟、串口、DDR 内存控制器和 eMMC 存储，然后把 Linux 内核从存储介质搬运到内存中并交出控制权。
* **在你的 OK3572-C SDK 中**：对应 **`u-boot/`** 目录以及瑞芯微闭源的 DDR 初始化固件（**`rkbin/`**），最终打包进启动分区（`uboot.img` / `idbloader.img`）。

---

### 2. Linux Kernel（内核） + Device Tree（设备树）

* **它的作用**：这是整个系统的核心大脑，运行在**内核态（Kernel Space）**，直接管辖所有硬件资源：
* **四大核心机制**：进程调度、内存管理、网络协议栈、虚拟文件系统（VFS）。
* **设备驱动（Drivers）**：控制网口、CAN、RS485、USB、NPU 等外设的具体代码（你后面要编的 `ec_master.ko` 和 `ec_generic.ko` 就运行在这一层）。
* **设备树（`.dtb`）**：描述板子硬件拓扑的“硬件说明书”（比如哪几个引脚接了千兆网口 PHY、中断号是多少），让同一份内核代码能适配不同的底板设计。


* **在你的 OK3572-C SDK 中**：对应 **`kernel-6.12/`** 目录，编译后生成内核镜像（`Image`）和设备树文件（`.dtb`），共同打包成 **`boot.img`**。

---

### 3. RootFS（根文件系统）

* **它的作用**：内核启动完成后，会挂载根文件系统并运行第一个用户态进程（`/sbin/init`）。没有它，系统只有驱动而没有任何交互界面、库文件和运行环境。它运行在**用户态（User Space）**，内部包含 4 层内容：
1. **系统基础库（C Library）**：如 `glibc` 或 `musl`，这是连接用户程序与内核系统调用（System Call）的桥梁，没有它，任何 C/C++ 程序都跑不起来。
2. **基础命令与 Shell**：在嵌入式系统中通常由 **BusyBox** 提供，把 `ls`、`cp`、`ip`、`insmod`、`sh` 等上百个常用命令集成在一个几百 KB 的可执行文件里。
3. **Init 初始化系统与后台服务**：负责开机时自动挂载 `/proc`、`/sys` 等虚拟文件系统，拉起网络、SSH 服务以及你配置自启动的 EtherCAT 主站服务（例如 `/etc/init.d/S99ethercat`）。
4. **第三方运行库与上层应用**：如你打算勾入的 `OpenCV` 动态库（`.so`）、IgH 命令行工具（`/usr/bin/ethercat`）以及你自己写的运动控制程序。


* **在你的 OK3572-C SDK 中**：整个根文件系统都由 **`buildroot/`** 自动化交叉编译并打包生成，最终产物就是 **`rootfs.img`**。

---

### 4. 分区表与存储介质布局（Glue / Partition Layout）

这三大部分编出来后，并不是随便丢进板子里的，而是按照一份**分区表**各就各位地存放在板载 64GB eMMC 的不同物理地址段上：

* 在你的 SDK 中，这份图纸就是 **`parameter.txt`**。它规定了 `uboot`、`boot`（内核+设备树）、`rootfs`（根文件系统）以及用户数据分区（`userdata`）各自从哪个地址开始、占多大空间。
* 整包烧录时的 **`update.img`**，本质上就是把 `parameter.txt` 加上上面所有分区的二进制镜像拼装在一起的合集包。

---

### 一句话串联启动全流程

芯片上电 → 运行 **U-Boot** 初始化内存 → U-Boot 读取 **设备树** 并把 **Linux 6.12 内核（`boot.img`）** 加载进内存启动 → 内核初始化完底层硬件驱动后，挂载 **Buildroot 根文件系统（`rootfs.img`）** → 启动 `/sbin/init` 执行开机脚本，拉起你的 **IgH EtherCAT 服务** 和上层控制应用。

# 二、emmc物理分区表结构（以瑞芯微Rockchip为例）

### 一、瑞芯微物理分区与 Linux 逻辑层对照表

| 瑞芯微分区的名字 | 对应的镜像文件 | 所属的 Linux 逻辑层 | 实际作用与现状（以 OK3572-C Linux 6.12 为例） |
| --- | --- | --- | --- |
| **`Parameter`** | `parameter.txt` | **分区表与启动参数** | 写在 eMMC 最开头，规定下面所有分区的起始地址、大小，以及传给内核的启动命令行（`bootargs`）。 |
| **`Loader`** | `MiniLoaderAll.bin` | **Bootloader（第一阶段）** | 芯片上电最先运行的闭源引导程序（来自 `rkbin/`），负责初始化 DDR 内存和 USB 烧录模式。 |
| **`Uboot`** | `uboot.img` | **Bootloader（第二阶段）** | 开源 U-Boot 引导程序，负责加载内核并跳转到 Linux。 |
| **`trust`** | `trust.img` | **Bootloader / 安全固件** | 存放 ARM TrustZone 安全世界固件（ATF/OP-TEE）。*(注：在 RK3572 等较新芯片中，它通常已直接合并打包进 `uboot.img` 里，不再单独占一个分区。)* |
| **`Resource`** | `resource.img` | **设备树（`.dtb`）+ 开机 Logo** | 打包存放编译好的设备树文件（`.dtb`）和 U-Boot 阶段显示的开机画面。 |
| **`Kernel`** | `kernel.img` | **Linux 内核** | 编译生成的 Linux 内核二进制本体（`Image`）。 |
| **`Boot`** | `boot.img` | **内核 + 设备树合集** | 早期主要放内存盘（`initrd`）；**在现在的 OK3572-C Linux 6.12 SDK 中，瑞芯微采用 FIT 格式，直接把 `Kernel`、`Resource`（设备树和 Logo）全部合并打进了一个 `boot.img` 里**，因此独立 `kernel` 和 `resource` 分区在现代版 `parameter.txt` 中往往已精简合并。 |
| **`System` / `Rootfs**` | `rootfs.img` | **根文件系统（RootFS）** | Android 习惯叫 `system`，而 Linux（Buildroot / Debian）中统一叫 **`rootfs`**。你用 Buildroot 编出来的整个根文件系统就烧在这里。 |
| **`Misc`** | `misc.img` | **系统状态标志位（辅助分区）** | 一个几十 KB 的小分区，充当普通系统和恢复模式之间的“信箱”。比如在系统里执行 OTA 升级重启前，会往 `misc` 写入一个标记，U-Boot 重启读到后就会自动引导进入 `Recovery`。 |
| **`Recovery`** | `recovery.img` | **独立急救/升级小系统** | 内部自带一套精简版内核和迷你文件系统，专门用于固件在线升级（OTA）或恢复出厂设置。纯工控场景如果不需要本地 OTA 升级，有时会直接裁剪掉该分区。 |
| **`Backup`** | `backup.img` | **备份分区（可选）** | 用于存放恢复出厂设置的备份固件包，现在多数 Buildroot 工业镜像中默认不启用。 |

---

### 二、为什么会有这两种不同的说法？

* **从“操作系统架构”视角看（逻辑划分）**：任何嵌入式 Linux（无论是瑞芯微、NXP 还是 ST），本质上都只有 **Bootloader → 内核与设备树 → 根文件系统** 这三层软件，外加一张分区表。
* **从“烧录工具视角”看（物理划分）**：当你在电脑上打开瑞芯微烧录工具（RKDevTool）或查看 SDK 里的 `parameter.txt` 时，看到的就是你提到的这一列**物理分区表**。瑞芯微早期为了兼容 Android 生态并支持双系统恢复，把内核、设备树、安全固件拆成了十几个细碎的分区；到了现在的 RK3572 / RK3588 Linux 6.12 时代，已经高度精简，核心烧录分区通常只剩下 **`uboot`、`misc`、`boot`（含内核+设备树）、`recovery`（可选）、`rootfs`（Buildroot 系统）** 这几个。

### 对你当前开发的直接对照

你以后在 RKDevTool 里操作时，只需要记住这两条对应关系就够了：

* 改了 `kernel-6.12/`（比如开启 `PREEMPT_RT` 或修改网口设备树） → 对应烧录 **`boot`** 分区（`boot.img`）。
* 改了 `buildroot/`（比如加入 OpenCV 或放入 IgH 工具与 `.ko` 模块） → 对应烧录 **`rootfs`** 分区（`rootfs.img`）。