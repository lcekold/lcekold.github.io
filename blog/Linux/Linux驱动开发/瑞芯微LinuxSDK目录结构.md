这就是瑞芯微/飞凌标准的 **Linux 整包 SDK（`OK3572-linux-source`）顶层目录**。图标右下角带**紫色小箭头**的（如 `kernel`、`common`、`build.sh`）是 Linux 下的**软链接（快捷方式）**，指向实际的子目录或脚本。

按功能可以分为四类：

### 1. 系统核心源码（你配 IgH 最常打交道）

| 目录 | 作用说明 |
| --- | --- |
| **`kernel-6.12/` & `kernel**` | **`kernel-6.12/` 是真正的 Linux 6.12 内核源码目录**，`kernel` 是指向它的软链接。开启 `PREEMPT_RT` 实时补丁、查看 RK3572 设备树以及编译 IgH 内核模块都指向这里。 |
| **`buildroot/`** | Buildroot 根文件系统构建工程，负责生成你的系统镜像、库文件和预装软件。 |
| **`u-boot/`** | 系统引导程序（Bootloader）源码，负责硬件上电初始化并加载内核。 |
| **`debian/` & `yocto/**` | 另外两种 Linux 发行版根文件系统的构建目录（你当前使用的是 Buildroot，这两个目录无需理会）。 |

### 2. 板级配置与外部组件

| 目录 | 作用说明 |
| --- | --- |
| **`device/`** | **板级配置文件目录**（位于 `device/rockchip/` 下）。存放 OK3572-C 的编译配置文件（`BoardConfig-*.mk`）、分区表（`parameter.txt`）及根文件系统叠加层配置。 |
| **`app/`** | 瑞芯微和飞凌官方自带的上层测试 Demo 源码（如音视频、串口、CAN 测试程序）。 |
| **`external/`** | 独立于 Buildroot 之外的第三方开源库与工具源码（如多媒体、相机 ISP、安全组件等）。 |

### 3. 编译器、固件与工具

| 目录 | 作用说明 |
| --- | --- |
| **`prebuilts/`** | **预编译工具链目录**。里面直接自带了现成的 `aarch64` 交叉编译器，交叉编译 IgH 时也可以直接指向这里的 GCC。 |
| **`rkbin/`** | 瑞芯微闭源底层固件（如 DDR 内存初始化、TrustZone 固件），打包启动镜像时自动调用。 |
| **`tools/`** | 打包与烧录工具集（包含 Linux/Windows 下的镜像打包工具及串口/USB 烧录工具）。 |
| **`common/`** | 软链接，指向 `device/rockchip/common/`，存放 SDK 的通用构建逻辑脚本。 |

### 4. 构建入口、输出与文档

| 目录 / 文件 | 作用说明 |
| --- | --- |
| **`build.sh` & `Makefile**` | **顶层编译入口脚本**。在终端里执行 `./build.sh` 可以交互式选择板级配置，或单独执行 `./build.sh kernel`、`./build.sh rootfs`、`./build.sh updateimg` 编译对应部分。 |
| **`output/`** | **最终编译产物输出目录**。编译完成后生成的 `boot.img`、`rootfs.img` 和完整烧录包 `update.img` 都会汇总到这里（或 `rockdev/` 软链接中）。 |
| **`rkflash.sh`** | Linux 宿主机下通过 USB OTG 直接给开发板烧录固件的命令行脚本。 |
| **`docs/` & `README.md**` | 官方开发文档与编译说明手册。

 |

---

### 给你的直接操作提示

你现在已经处于最关键的源码根目录了，接下来移植 IgH EtherCAT 只需重点盯住这三处：

1. **顶层编译控制**：在当前目录打开终端运行 `./build.sh`，先确认 SDK 能正常选择 OK3572-C 配置并完整编通一次。
2. **内核配置与模块编译**：针对 **`kernel-6.12/`** 开启 `PREEMPT_RT` 并作为 `KERNEL_DIR` 来交叉编译 `ec_master.ko` 和 `ec_generic.ko`。
3. **打包进系统**：通过 **`buildroot/`** 或 **`device/`** 下对应的文件系统 overlay 把编好的 IgH 文件打进最终的 `output/` 镜像里。