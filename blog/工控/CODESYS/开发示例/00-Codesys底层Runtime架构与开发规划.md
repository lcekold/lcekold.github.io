切入 CODESYS 底层 Runtime 开发，最快的路径是“先搭起最小可调试的 IDE + Runtime SDK 闭环，再按从内核底座到上层业务的顺序逐个击破组件机制”。

即便你完全没用过 CODESYS，也不需要去背诵复杂的梯形图或运动控制库，只需要掌握**最基础的建工程、装描述文件、编译下载**操作（用来验证你写的 C 组件），就能直接按以下 **6 个阶段** 展开学习：

---

### 第零阶段：搭建“IDE + Runtime SDK”最小调试闭环（1~2 天）

**目标**：在电脑上建立能编译 C 组件、能加载进 Runtime、能用 IDE 触发测试的最小开发环境。

1. **准备两套核心工具**：
* **上位机**：安装 **CODESYS Development System V3**（用于写几行测试 ST 代码、编译 `.library` 库、导入 `.devdesc.xml` 并点击下载）。
* **底层开发包**：获取对应版本的 **CODESYS Runtime Toolkit / SDK**（包含核心头文件 `CmpStd.h`、`CmpItf.h`、各类 `*Itf.m4` 接口定义文件、`.m4` 预处理工具以及模板工程）。


2. **熟悉最小 IDE 闭环操作**：
* 学会在 IDE 里新建标准工程 $\rightarrow$ 扫描连接本机软 PLC（或 Linux 目标板） $\rightarrow$ 编译并登录下载（Login） $\rightarrow$ 启动（Start）与查看设备日志（Log 标签页）。


3. **打通 C 组件编译与加载**：
* 拿 SDK 自带的 `CmpTemplate`（空壳组件模板）编译出第一个动态库（Windows 下为 `.dll`，Linux 下为 `.so`）。
* 修改配置文件 `CODESYSControl.cfg`，在 `[ComponentManager]` 下添加 `Component.x=CmpTemplate`，重启 Runtime 并确认组件成功加载。



---

### 第一阶段：吃透 Runtime 微内核与 `.m4` 代码生成机制（3~4 天）

**目标**：理解“组件是如何被 `CmpMgr` 发现、绑定并驱动起来的”，彻底看懂 CODESYS 特有的 `.m4` 宏工程体系。

1. **掌握 `.m4` 预处理构建链路**：
* CODESYS 的跨平台与组件解耦高度依赖 `.m4` 宏文件。重点学习如何编写 **`Itf.m4`**（对外声明本组件提供的接口）和 **`Dep.m4`**（声明本组件依赖哪些系统接口），以及构建脚本如何把它们自动生成 `Itf.h`、`Dep.h` 和静态函数指针表。


2. **吃透组件标准入口与 9 步生命周期**：
* `ComponentEntry`：组件唯一导出符号，交换函数表指针。
* `ExportFunctions` / `ImportFunctions`：向 `CmpMgr` 登记（`EXPORT_STMT`）和查询（`IMPORT_STMT`）全局 API。
* `HookFunction`：跟踪上电正序初始化（`CH_INIT` $\rightarrow$ `CH_INIT2` $\rightarrow$ `CH_INIT3`）、后台周期心跳（`CH_COMM_CYCLE`）和关机逆序销毁（`CH_EXIT3` $\rightarrow$ `CH_EXIT2` $\rightarrow$ `CH_EXIT`）的完整时序。


3. **动手里程碑**：
* 自己从零写一个 `CmpHello` 组件，在 `Dep.m4` 中引入 `CmpLogItf.m4`，在各个 `CH_INIT*` 钩子中调用 `CAL_LogAdd` 打印日志，启动 Runtime 后在 IDE 的设备 Log 窗口亲眼看到各阶段的执行顺序。



---

### 第二阶段：掌握操作系统抽象层（`Sys*`）与事件总线（3~5 天）

**目标**：学会用 CODESYS 标准跨平台接口写多线程、并发同步与状态联动逻辑（禁止在业务组件里直接写死 POSIX 或 Win32 API）。

1. **核心 `Sys*` 组件实战**：
* **内存与配置**：`SysMem`（`SysMemAllocData` / `SysMemFreeData`）、`CmpSettings`（从 `CODESYSControl.cfg` 读取自定义配置项）。
* **线程与锁**：`SysTask`（创建后台工作线程 `SysTaskCreate`、睡眠 `SysTaskWaitSleep`、安全退出标志检查 `SysTaskCheckExit`）、`SysSem` / `SysMutex`（保护前后台共享缓冲区）。
* **通信外设**：`SysCom`（串口/RS-485 读写与超时配置）或 `SysSocket`（TCP/UDP 收发）。


2. **事件发布与订阅（`CmpEventMgr`）**：
* 学习如何订阅 `CmpApp` 发出的全局状态事件（`EVT_PrepareStart`、`EVT_StartDone`、`EVT_PrepareStop`、`EVT_StopDone`），做到 PLC 一点击停止，底层组件立刻感知并复位状态。


3. **动手里程碑**：
* 在 `CmpHello` 中创建一个 `SysTask` 后台线程，每 500 ms 累加一个受互斥锁保护的计数器；同时订阅 `CmpApp` 事件，在 IDE 点击 Start/Stop 时打印状态切换日志。



---

### 第三阶段：IEC 外部库支撑组件开发（`DEF_API` 桥接）（4~5 天）

**目标**：打通“上层 PLC 的 ST 代码”直接调用“底层 C/C++ 函数”的链路。

1. **掌握双端对接规范**：
* **C 端（`Itf.m4`）**：使用 `DEF_API` 声明接口，观察 `.m4` 生成的传参结构体（`tagxxx_struct`）和 `void CDECL CDECL_EXT xxx(xxx_struct *p)` 包装函数，重点注意 **PLC 与 C 之间的内存对齐（1/2/4/8 字节对齐）与数据类型映射**（如 `INT` 对应 `RTS_I16`，`DINT` 对应 `RTS_I32`，`POINTER` 对应 `RTS_UINTPTR`）。
* **IEC 端（`.library`）**：在 IDE 中创建库工程，声明带 `{attribute 'external'}` 的函数（`FUNCTION`）和功能块（`FUNCTION_BLOCK`），编译生成 `.library` 并安装到库存储库。


2. **理解 `CmpApp` 重定位与非阻塞红线**：
* 体会下载工程时 `CmpApp` 如何解析外部符号（故意不加载 C 组件，验证 IDE 报 `Unresolved reference` 的机制）。
* 掌握异步执行模式：ST 调用底层 C 函数触发耗时操作时，C 函数只负责向后台 `SysTask` 投递请求并立即返回 `BUSY`，由后台线程干活，下一周期再查询完成状态。


3. **动手里程碑**：
* 编写一个包含 `MyMathAdd` 函数和 `FB_AsyncWorker` 功能块的外部库，在 PLC 工程的 ST 程序里周期调用，验证参数传递、结构体修改和后台异步结果返回。



---

### 第四阶段：标准设备驱动组件（`IoDrv`）与设备描述 XML（1~2 周）

**目标**：掌握 CODESYS 最核心的硬件驱动模型，能够开发自定义总线主从站或板载外设驱动。

1. **编写设备描述文件（`.devdesc.xml`）**：
* 理解 `<DeviceIdentification>`（`Type`、`Id`、`Version` 三元组匹配规则）、`<Connector moduleType="...">`（主站与从站连接器拓扑）、`<HostParameterSet>`（配置参数 `ParameterId` 与输入/输出 I/O 映射通道）、`<BitfieldType>`（位域拆分）以及多语言 `<Strings>`。


2. **实现 `ICmpIoDrv` 标准驱动接口**：
* `IoDrvCreate` / `IoDrvDelete`：驱动实例的创建与销毁。
* `IoDrvUpdateConfiguration`：遍历 `IoConfigConnector` 树，按 `moduleType` 认领节点（`IoMgrConfigSetDriver`），读取 XML 参数（`IoMgrConfigGetParameter`）。
* `IoDrvUpdateMapping`：解析 `IoConfigTaskMap` 与 `IoConfigChannelMap`，绑定 `%I` / `%Q` 过程映像地址。
* `IoDrvReadInputs` / `IoDrvWriteOutputs`：在实时任务周期内使用 `IoMgrCopyInputLE` / `IoMgrCopyOutputLE` 与后台线程维护的共享镜像快速交换数据。
* `IoDrvScanModules`：响应 IDE 右键“扫描设备”，现场探测总线槽位并组装 `IoConfigConnector` 列表返回。


3. **动手里程碑**：
* 完整实现一个虚拟（或基于串口/Loopback）主站 + 从站模块的 `IoDrv` 驱动与 `.devdesc.xml`，在 IDE 中完成设备描述安装、在线扫描识别从站、修改配置参数、绑定 `%I/%Q` 变量并在 ST 中实时读写数据。



---

### 第五阶段：系统诊断、自定义 Shell 与工程级排错（持续深化）

**目标**：具备独立排查工业现场疑难杂症（周期超时、总线丢帧、内存越界、诊断报错）的能力。

1. **设备诊断体系落地**：
* 通过修改 `IoConfigConnector->dwFlags`（`NDSTATE_RUNNING` / `NDSTATE_ERROR` / `NDSTATE_DIAG_AVAILABLE`）控制 IDE 设备树红/黄/绿灯。
* 使用 `CAL_LogDiagnosis2` 上报结构化整型错误码，并在 `.devdesc.xml` 中配置 `<DiagDefinitions>` 实现多语言故障翻译。


2. **开发 `CmpPlcShell` 专属调试命令**：
* 注册自定义 PLC Shell 命令（如 `powerdiag`、`busstat`），在现场无需附加 GDB，直接通过 IDE 的 **PLC Shell** 窗口输入命令即可实时打印底层队列深度、重传计数和槽位寄存器快照。


3. **底层系统级调优与排错**：
* 掌握 Linux 下的 **`gdb` 附加调试**（排查段错误与死锁）、**`tcpdump` / Wireshark** 抓包分析二层帧与协议时序，以及 **`PREEMPT_RT` 实时内核**下的任务周期抖动与 Watchdog 超时分析。



---

### 学习路线总览表

| 阶段 | 核心主题 | 关键技术点与 API | 阶段验收标准 |
| --- | --- | --- | --- |
| **0. 环境闭环** | IDE 与 SDK 准备 | `CODESYSControl.cfg`、`CmpTemplate` | 成功加载空壳 `.dll`/`.so` 并连接软 PLC |
| **1. 微内核底座** | 组件生命周期与 `.m4` | `Itf.m4`/`Dep.m4`、`ComponentEntry`、`HookFunction` | 在 Log 中完整打印 `CH_INIT` 到 `CH_EXIT` 轨迹 |
| **2. 并发与事件** | 跨平台系统抽象层 | `SysTask`、`SysMutex`、`SysCom`、`CmpEventMgr` | 后台线程安全运行，且能响应 PLC 启停事件 |
| **3. IEC 外库桥接** | ST 与 C 双向调用 | `DEF_API`、`CDECL_EXT`、`{attribute 'external'}` | ST 代码成功调用自定义 `.library` 中的 C 函数/FB |
| **4. 硬件驱动** | `IoDrv` 与设备描述 XML | `ICmpIoDrv`、`.devdesc.xml`、`IoMgrCopyInputLE` | 实现设备扫描、参数配置、I/O 映射与周期读写 |
| **5. 诊断与调优** | 现场排错与工程化 | `NDSTATE_*`、`CAL_LogDiagnosis2`、`CmpPlcShell` | 实现红黄绿状态灯、多语言报警与 Shell 诊断命令 |