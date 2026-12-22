Linux 内核源码（对应飞凌 SDK 中的 `kernel/` 目录）按功能模块高度分层，核心目录可分为**硬件架构、核心子系统、设备驱动、构建与文档**四大类：

### 1. 硬件架构与板级描述（嵌入式开发最常改）

| 目录 | 作用与核心内容 |
| --- | --- |
| **`arch/`** | **处理器架构相关代码**。每个子目录对应一种架构（如 `arm64/`、`arm/`、`x86/`、`riscv/`）。在 OK3572-C（ARM64）开发中，**设备树（`.dts` / `.dtsi`）** 位于 `arch/arm64/boot/dts/rockchip/`，**默认配置文件（`defconfig`）** 位于 `arch/arm64/configs/`。 |
| **`include/`** | **全局头文件**。`include/linux/` 存放内核通用数据结构与驱动 API（编译外部模块如 IgH 时会直接引用这里）；`include/uapi/` 存放暴露给用户态程序的系统调用和结构体定义。 |

### 2. 内核核心子系统

| 目录 | 作用与核心内容 |
| --- | --- |
| **`kernel/`** | **内核核心调度与机制**。包含进程调度（`sched/`）、中断处理（`irq/`）、定时器（`time/`）、实时抢占（`PREEMPT_RT` 相关逻辑）、锁机制及信号量等核心代码。 |
| **`mm/`** | **内存管理（Memory Management）**。负责虚拟内存、物理页分配（Buddy/Slab 分配器）、缺页异常、DMA 内存映射及缓存一致性管理。 |
| **`fs/`** | **虚拟文件系统（VFS）与具体文件系统**。包含 `ext4/`、`fat/`、`proc/`、`sysfs/`、`overlayfs/` 等实现。 |
| **`net/`** | **网络协议栈**。包含 TCP/IP（`ipv4/`、`ipv6/`）、Socket 层（`socket.c`）、CAN 总线协议栈（`can/`）、桥接与调度（`sched/`）等。注：底层的网卡硬件驱动不在 `net/`，而在 `drivers/net/`。 |
| **`ipc/`** | **进程间通信**。实现消息队列、信号量、共享内存等 System V / POSIX IPC 机制。 |
| **`init/`** | **内核启动初始化**。包含入口文件 `main.c`（`start_kernel()` 函数所在处），负责挂载根文件系统并启动第一个用户态进程（`init`）。 |

### 3. 设备驱动与外部扩展

| 目录 | 作用与核心内容 |
| --- | --- |
| **`drivers/`** | **设备驱动程序（占整个内核源码体积的一半以上）**。按总线和外设分类存放，例如：<br>

<br>• `drivers/net/ethernet/`：有线网卡驱动（瑞芯微千兆网口对应的 `stmicro/stmmac/` 就在这里，做 IgH 原生网卡适配时改的就是这一块）<br>

<br>• `drivers/gpio/`、`drivers/spi/`、`drivers/i2c/`、`drivers/tty/`：常规片上外设驱动<br>

<br>• `drivers/pci/`、`drivers/usb/`、`drivers/dma/`：高速总线与 DMA 控制器驱动 |
| **`sound/`** | **音频子系统（ALSA）**。包含声卡驱动、编解码器（Codec）及音频框架。 |
| **`crypto/`** | **加密算法库**。提供 AES、SHA、国密等软件及硬件加密引擎接口。 |
| **`security/`** | **安全框架**。包含 SELinux、AppArmor、TEE 接口及安全启动相关模块。 |
| **`block/`** | **块设备层**。管理 eMMC、SD 卡、NVMe 等块设备的 I/O 调度队列。 |
| **`lib/`** | **内核通用库函数**。提供字符串操作、CRC 校验、红黑树、链表等基础数据结构，供内核其他模块调用（内核态不能直接使用标准 C 库 `glibc`）。 |

### 4. 构建系统、工具与文档

| 目录 / 文件 | 作用与核心内容 |
| --- | --- |
| **`scripts/`** | **编译与配置工具脚本**。包含 `Kconfig` 解析器、`menuconfig` 界面程序、设备树编译器（`dtc`）及模块签名工具。 |
| **`tools/`** | **配套用户态调试与性能工具**。例如测实时延时的 `tools/testing/`、性能分析工具 `tools/perf/` 等。 |
| **`Documentation/`** | **官方内核文档**。包含设备树绑定规范（`devicetree/bindings/`）、驱动开发指南及内核参数说明。 |
| **`Makefile` & `Kconfig**` | **顶层构建入口**。`Makefile` 控制编译规则与内核版本号，`Kconfig` 定义配置菜单的层级与依赖关系。 |

---

### 给嵌入式开发的快速定位规律

在实际做板级移植或驱动调试（比如在 OK3572-C 上配设备树或编译 IgH 模块）时，90% 的操作都集中在三个位置：

1. **改硬件引脚/外设开启状态** → `arch/arm64/boot/dts/rockchip/`
2. **改内核功能开关（如 `PREEMPT_RT`）** → `arch/arm64/configs/` 或根目录执行 `make menuconfig` 生成的 `.config`
3. **查外设或网卡驱动源码** → `drivers/` 对应子目录

