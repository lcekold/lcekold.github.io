# 一、CM（Component Manager，组件管理器）

![CmpMgr内部结构与管理范围](../../../../img/codesys/运行时/CmpMgr内部结构与管理范围.png)

CODESYS 中的 CM（Component Manager，底层模块名为 CmpMgr） 是 Runtime System 的微内核与调度中枢。从架构边界上，它分为底层 C/C++ 运行时核心（真正的调度引擎）与上层 IEC 61131-3 应用封装库；而在底层 CmpMgr 内部，则由四大核心功能子系统协同运转。

## 1.1 上层IEC应用库

在 CODESYS IDE 中供 PLC 逻辑调用的标准库。它不包含任何调度能力，仅是对底层 CmpMgr 查询接口和系统关机事件的只读封装，用于在 IEC 程序中获取已加载组件列表或响应掉电事件。

## 1.2 底层Runtime核心（CmpMgr模块）

位于操作系统抽象层（Sys*）与业务功能组件（Cmp*）之间，直接接管内存、库加载、函数指针路由和全生命周期状态机。

CmpMgr内部有四大核心子系统：

### 1.2.1 组件加载与注册子系统

负责把分散在静态代码或外部动态库中的组件收集起来，建立全局花名册。

* **加载清单解析**：启动时读取 CODESYSControl.cfg 中的 [ComponentManager] 配置段（如 Component.0=CmpMgr、Component.1=SysMem），确定组件加载序列以及同名组件的重载（Overload）规则。

* **双通道装载机制**：

    * **静态装载**：遍历编译期生成的静态组件数组（StaticComponents），适用于无文件系统的 MCU 或 RTOS 平台。

    * **动态装载**：在 Linux / Windows 平台上调用 SysModuleLoad() 动态加载 .so 或 .dll 共享库。

* **入口握手与实例登记**：调用每个组件的统一入口 

    ComponentEntry(INIT_STRUCT *pInitStruct)。CM 通过 pInitStruct 将自身的注册/查询回调指针注入组件，同时回收组件返回的 CMPID、版本号及 HookFunction 指针，写入全局组件注册表。

### 1.2.2 API 路由与依赖解析子系统

负责在组件之间建立“不依赖头文件硬链接”的动态函数调用桥梁，实现模块解耦与按需裁剪。

* 全局函数路由表（API Table）：在内存中维护一张以函数名字符串为索引、以函数指针（RTS_VOID_FUNCTION）和接口版本为值的全局哈希查找表。

* 服务导出（Export 阶段）：CM 依次调用各组件的 ExportFunctions() 回调，执行由 *Itf.m4 宏文件展开的 EXPORT_STMT（底层调用 CMRegisterAPI / CMRegisterAPI2），将组件对外提供的函数地址登记到全局路由表。

* 依赖解析与降级（Import 阶段）：导出完成后，CM 调用各组件的 ImportFunctions() 回调，执行由 *Dep.m4 展开的 IMPORT_STMT（底层调用 CMGetAPI / CMGetAPI2）：

    * 强依赖（REQUIRED_IMPORTS）：若路由表中找不到目标函数，CM 立即判定依赖校验失败，中止启动并触发回滚。
    * 弱依赖（OPTIONAL_IMPORTS）：若目标组件已被裁剪，对应函数指针保持为 NULL。运行期代码通过 CHK_<函数名> 宏判空后跳过调用，实现功能无感降级。

### 1.2.3 生命周期与 Hook 调度引擎
作为 Runtime 的状态机中枢，驱动所有已注册组件按严格同步的时序推进状态。

* 多阶段初始化调度（正序执行）：CM 遍历组件注册表，逐阶段广播 HookFunction(ulHook, ulParam1, ulParam2)：
    1. CH_INIT：各组件仅初始化内部全局变量与数据结构（此时严禁调用外部组件 API）。
    2. CH_INIT2：所有组件本地结构就绪，开始调用外部组件接口、向 CmpEventMgr 注册或订阅事件。
    3. CH_INIT3：基础服务全部就绪，创建后台实时/非实时线程（SysTaskCreate）、初始化板级硬件外设并加载 Boot 工程。
    4. CH_INIT_TASKS & CH_INIT_COMM：正式启动 IEC 任务调度器并开放网关/在线调试通信端口。
* 主循环轮询驱动：在裸机或单线程主循环架构下，宿主 main() 周期性调用 CMCallHook(CH_COMM_CYCLE, ...)，由 CM 分发后台非实时通信与状态机轮询。
* 安全退出调度（严格逆序执行）：收到停止或重启指令时，CM 按与启动完全相反的顺序广播 CH_EXIT_COMM → CH_EXIT_TASKS → CH_EXIT3 → CH_EXIT2 → CH_EXIT，确保后创建、依赖深层的资源先释放，防止析构死锁或野指针访问。

### 1.2.4. 系统控制、诊断与事件协调模块

负责整个 Runtime 的顶层启停控制、异常回滚以及系统级状态监控。

* 顶层启停与异常回滚：对外提供 CMInit() 与 CMExit() 作为宿主平台控制 Runtime 生命周期的唯一总开关。一旦任一组件在 CH_INIT* 阶段返回非 ERR_OK 错误码，该模块立即中断启动序列，并对已完成初始化的组件执行逆序清理。

* 组件检索与诊断接口：提供 CMGetComponentByName()、CMGetComponentById()、CMGetFirstComponent() / CMGetNextComponent() 等底层遍历接口，供调试工具、日志系统或命令行诊断当前加载的组件列表与运行状态。

* 全局事件联动：配合 CmpEventMgr 发布系统级生命周期事件（如关机准备事件 EVT_PrepareExit、组件禁用通知等），让存储组件或外设驱动在断电前及时保存掉电保持数据（Retain Data）。

CODESYS 组件管理器（`CmpMgr`）对单个组件的管控贯穿**加载握手、接口绑定、分阶段初始化、周期运行、逆序销毁**五个连续阶段。组件本身不主动决定何时启动或退出，而是暴露标准入口与回调指针，由 `CmpMgr` 统一驱动状态机流转。

---

# 二、组件中CM的工作流程

![单个组件与CM交互图](../../../../img/codesys/运行时/单个组件与CM交互图.png)

### 一、 阶段 1：加载与入口握手（Loading & Handshake）

1. **定位与装载**：`CmpMgr` 启动时读取 `CODESYSControl.cfg` 中的 `[ComponentManager]` 清单（动态库模式通过 `SysModuleLoad` 加载 `.so` / `.dll`），或遍历编译期静态组件数组 `StaticComponents`（无文件系统 MCU 模式）。
2. **调用统一入口 `ComponentEntry(INIT_STRUCT *pInitStruct)**`：这是组件暴露给运行时的唯一硬编码 C 导出符号。
3. **双向信息交换**：
    * **CM 注入上下文**：`CmpMgr` 通过 `pInitStruct` 将核心管理函数指针（如 `pfCMRegisterAPI`、`pfCMGetAPI`）传递给组件。
    * **组件上报身份**：组件向 `pInitStruct` 回填自身的 `CMPID`、版本号，以及 `ExportFunctions`、`ImportFunctions` 和 **`HookFunction`** 三个核心回调函数指针。

4. **写入注册表**：`CmpMgr` 将该组件登记到全局组件注册表中，标记为已注册状态。

---

### 二、 阶段 2：接口导出与依赖绑定（Export & Import）

为避免组件加载顺序不同引发循环依赖死锁，`CmpMgr` 将接口绑定拆分为两轮全局遍历：

1. **第一轮：服务导出（`ExportFunctions`）**
    * `CmpMgr` 依次调用所有已注册组件的 `ExportFunctions()` 回调。
    * 组件展开 `*Itf.m4` 生成的 `EXPORT_STMT` 宏，调用 `CMRegisterAPI()` 将本组件实现的 C 函数地址登记到 `CmpMgr` 的全局 API 路由表。


2. **第二轮：依赖解析（`ImportFunctions`）**
    * 待所有组件完成导出后，`CmpMgr` 再次遍历调用每个组件的 `ImportFunctions()` 回调。
    * 组件展开 `*Dep.m4` 生成的 `IMPORT_STMT` 宏，调用 `CMGetAPI()` 按函数名查询路由表，将目标地址填入本地静态函数指针 `pf...`。
    * **依赖校验分支**：若 `REQUIRED_IMPORTS`（强依赖）查找失败，`ImportFunctions()` 返回错误码，`CmpMgr` 立即中止该组件的后续流程并触发清理；若 `OPTIONAL_IMPORTS`（弱依赖）缺失，指针保持 `NULL`，组件继续运行并在代码中通过 `CHK_<函数名>` 宏安全跳过调用。

---

### 三、 阶段 3：多阶段初始化与周期运行（Init & Runtime Loop）

依赖解析通过后，`CmpMgr` 统一通过调用组件的 `HookFunction(ulHook, ulParam1, ulParam2)` 推进生命周期：

| 触发 Hook 宏 | 执行时机 | 组件内部核心动作 | 开发约束与禁忌 |
| --- | --- | --- | --- |
| **`CH_INIT`** | 第一阶段初始化 | 初始化组件自身的全局变量、内部链表与静态状态标志。 | **严禁调用外部组件 API**，因为其他组件尚未完成本地初始化。 |
| **`CH_INIT2`** | 第二阶段初始化 | 调用外部组件接口：通过 `CmpSettings` 读取配置，向 `CmpEventMgr` 注册或订阅事件回调。 | 所有组件本地结构已就绪，可安全建立跨组件调用。 |
| **`CH_INIT3`** | 第三阶段初始化 | 创建后台工作线程（`SysTaskCreate`）、初始化板级硬件外设、申请内存池或加载 Boot 工程。 | 底层基础服务已全部可用，适合启动独立线程与硬件。 |
| **`CH_INIT_TASKS`** **`CH_INIT_COMM`** | 任务与通信启动 | `CmpSchedule` 启动 IEC 周期任务；通信组件开启网关与在线调试端口监听。 | 系统正式对外提供服务与执行 PLC 控制逻辑。 |
| **`CH_COMM_CYCLE`** | 稳态运行主循环 | 在主循环中被周期性触发，处理非实时通信报文（如在线监控、文件传输）与状态机轮询。 | **禁止阻塞**；耗时或硬实时操作必须放在 `SysTask` 独立线程中。 |

---

### 四、 阶段 4：逆序退出与资源卸载（Reverse Exit & Unload）

当收到系统关机、重启指令，或某个组件在初始化中途报错触发回滚时，`CmpMgr` 严格按照**与启动完全相反的顺序**广播退出 Hook，确保底层依赖资源最后释放：

1. **`CH_EXIT_COMM` → `CH_EXIT_TASKS**`：先切断外部通信端口并停止 IEC 任务调度，阻止新请求进入。
2. **`CH_EXIT3`**：停止并销毁组件在 `CH_INIT3` 创建的后台线程（`SysTaskDelete`），关闭硬件驱动句柄。
3. **`CH_EXIT2`**：向 `CmpEventMgr` 注销所有事件订阅（`EventUnregisterCallbackFunction`）并删除自建事件，解除跨组件绑定。
4. **`CH_EXIT`**：释放组件在 `CH_INIT` 阶段分配的内存与内部结构。
5. **注销与卸载**：`CmpMgr` 从全局路由表删除该组件的导出函数条目，移出组件注册表；若为动态库加载模式，最后调用 `SysModuleUnload` 卸载共享库文件。
---


# 三、CmpMgr管理哪些组件

在 CODESYS Runtime 中，`CmpMgr` 管理的组件严格按照**前缀命名规范**分为两大阵营：**`Sys*` 系列**（操作系统抽象层，屏蔽 Linux / Windows / 单片机底层差异）和 **`Cmp*` 系列**（运行时核心业务与协议层）。

按功能职责划分，除 `CmpApp` 外，整个系统主要由以下 **5 大类核心组件**构成：

---

### 3.1 操作系统抽象层（`Sys*` 系列）

这一层直接对接底层操作系统（如 Linux 内核或 RTOS），为上层所有 `Cmp*` 组件和自定义驱动提供统一的跨平台系统调用接口：

| 组件名称 | 核心职责 | 典型接口与使用场景 |
| --- | --- | --- |
| **`SysMem`** | 内存管理 | 提供动态内存分配与释放（`SysMemAllocData` / `SysMemFreeData`），统一管理堆内存边界。 |
| **`SysTask`** | 多任务与线程管理 | 创建、挂起、销毁后台工作线程（`SysTaskCreate` / `SysTaskWaitSleep`），驱动组件自定义的异步通信线程。 |
| **`SysSem` / `SysMutex**` | 线程同步与互斥 | 提供信号量与互斥锁，保护多线程（如周期任务线程与总线收发线程）之间的共享数据安全。 |
| **`SysTime` / `SysTimeRtc**` | 时钟与高精度计时 | 获取毫秒/微秒级单调运行时间（`SysTimeGetMs` / `SysTimeGetUs`）以及读写硬件实时时钟（RTC）。 |
| **`SysCom`** | 串口通信驱动 | 封装底层 UART / RS-232 / RS-485 设备的打开、波特率配置与字节流收发。 |
| **`SysSocket`** | 网络套接字 | 封装标准 TCP / UDP Socket 接口，支撑网络通信与总线协议栈。 |
| **`SysFile` / `SysDir**` | 文件与目录操作 | 读写控制器本地文件（如加载 `.app` 工程文件、解析 `CODESYSControl.cfg` 配置）。 |
| **`SysModule`** | 动态库加载 | 封装 Linux 的 `dlopen`/`dlsym` 与 Windows 的 `LoadLibrary`，供 `CmpMgr` 动态加载 `.so`/`.dll` 组件。 |
| **`SysExcept`** | 硬件与系统异常捕获 | 捕获段错误（SegFault）、除零、非法指令等致命异常，触发安全停机或现场保存。 |

---

### 3.2 运行时核心控制引擎（`Cmp*` 基础底座）

这一层与 `CmpApp` 紧密配合，共同构成 PLC 控制器的核心执行引擎：

| 组件名称 | 核心职责 | 典型接口与使用场景 |
| --- | --- | --- |
| **`CmpSchedule`** | **IEC 实时任务调度器** | 按设定的扫描周期（如 1 ms、10 ms）精确唤醒并调度 IEC 任务，同时监控任务超时（Watchdog）。 |
| **`CmpIecTask`** | IEC 任务上下文管理 | 维护每个 PLC 任务的状态、优先级、堆栈与执行周期统计信息。 |
| **`CmpEventMgr`** | **全局事件发布/订阅总线** | 实现组件间低耦合联动（`EventOpen` / `EventPost`），例如监听 `CmpApp` 发出的“PLC 停止”或“准备下载”事件。 |
| **`CmpSettings`** | 系统配置读写 | 解析并读写 `CODESYSControl.cfg` 配置文件中的键值对参数（`SettgGetStringValue` / `SettgGetIntValue`）。 |
| **`CmpLog`** | **系统日志与诊断中心** | 统一记录各组件的运行日志与故障诊断信息（`CAL_LogAdd` / `CAL_LogDiagnosis2`），供 IDE 和 Web 端查询。 |
| **`CmpRetain`** | 掉电保持数据管理 | 管理 `VAR RETAIN` 和 `VAR PERSISTENT` 变量区，在断电或热复位时将关键数据存入 NVRAM / Flash。 |
| **`CmpAppBP` / `CmpAppForce**` | 调试断点与变量强制 | 支撑工程师在 IDE 中打断点单步调试（Breakpoint）以及在线强制修改 I/O 或内部变量值（Force）。 |

---

### 3.3 I/O 与现场总线支撑层（硬件驱动中枢）

所有板载外设驱动（`IoDrv`）和工业现场总线协议栈（EtherCAT、PROFINET、CANopen、Modbus）都建立在这一层之上：

| 组件名称 | 核心职责 | 典型接口与使用场景 |
| --- | --- | --- |
| **`CmpIoMgr`** | **I/O 管理器（驱动大管家）** | 管理所有注册的 `IoDrv` 驱动实例，分发硬件配置（`IoDrvUpdateConfiguration`），并在每个周期驱动输入/输出过程映像（Process Image）刷新。 |
| **`CmpIoDrvIec`** | IEC 层 I/O 访问桥梁 | 允许上层 ST 程序通过通用接口查询总线状态、获取驱动句柄或触发主从站诊断。 |
| **`CmpCAA*` 系列**<br>

<br>*(如 `CmpCAACallback`、`CmpCAAMemBlockMan`)* | CAA 自动化基础组件 | 为现场总线协议栈提供无锁内存块池（MemBlock）、事件回调与时间片管理，是 EtherCAT / CANopen 等官方库的底层依赖。 |

---

### 3.4 IDE 在线通信与路由层（连接上位机）

当你在电脑上打开 CODESYS IDE 搜索控制器、下载程序、在线监控变量时，后台全靠这组组件完成通信：

| 组件名称 | 核心职责 | 典型接口与使用场景 |
| --- | --- | --- |
| **`CmpBlkDrvUdp` / `Tcp` / `Com**` | 物理链路块驱动 | 将 CODESYS 通信数据帧封装进 UDP、TCP 或串口收发；IDE 局域网扫描设备靠的就是 `CmpBlkDrvUdp`。 |
| **`CmpRouter`** | **CODESYS 专有网络路由器** | 根据节点地址（Node Address）在多个物理网口、串口及内部虚拟通道之间路由数据包。 |
| **`CmpChannelServer` / `Mgr**` | 在线会话通道管理 | 建立并维护 IDE 与控制器之间的可靠长连接通道，保障大数据量下载不丢包。 |
| **`CmpBinTagUtil`** | 二进制标签编解码 | 实现 CODESYS 专有的 `BinTag` 二进制协议打包与解包，所有在线调试指令均采用此格式传输。 |
| **`CmpSrv` / `CmpDevice**` | 在线服务与设备身份响应 | `CmpDevice` 向 IDE 报告控制器的 Target ID 和版本；`CmpSrv` 分发处理在线读写变量、启停 PLC 等具体指令。 |

---

### 3.5 高级功能与安全扩展层（按需裁剪组件）

这一类组件根据控制器的硬件资源和产品定位，在配置文件中灵活启用或裁剪：

| 组件名称 | 核心职责 | 典型应用场景 |
| --- | --- | --- |
| **`CmpWebServer` / `V3**` | 内置 Web 服务器 | 支撑 WebVisu 网页端人机界面以及设备诊断网页后台。 |
| **`CmpOPCUAServer`** | OPC UA 服务端 | 将 PLC 符号变量直接暴露为标准 OPC UA 节点，供 MES / SCADA 系统跨平台采集。 |
| **`CmpPlcShell`** | PLC 命令行诊断终端 | 对应 IDE 中的 **PLC Shell** 窗口，支持执行 `mem`（查内存）、`log`（看日志）、`rtsinfo` 等底层诊断命令。 |
| **`CmpTraceMgr`** | 实时变量采样跟踪 | 对应 IDE 中的 **Trace** 功能，在每个任务周期高速采样变量波形供分析。 |
| **`CmpUserMgr` / `CmpSecurityManager**` | 用户权限与安全加密 | 管理控制器在线登录账号密码、操作权限分级以及 TLS 证书加密通信。 |

---

### 工程部署中的按需裁剪规律

在 Linux 控制器上，你可以通过查看配置文件 **`CODESYSControl.cfg`** 的 `[ComponentManager]` 段落，直观看到当前系统实际加载了哪些组件（例如 `Component.1=CmpBlkDrvUdp`、`Component.2=CmpWebServer` 等）：

* 核心底座（如 `SysMem`、`CmpApp`、`CmpSchedule`、`CmpIoMgr`、`CmpRouter`）通常直接静态编译进主程序 `codesyscontrol` 中，保证最小系统稳定启动；
* 现场总线驱动、Web 服务、OPC UA 以及厂商自定义驱动（如 `XJ_PowerModule`）则通常作为独立的 `.so` 动态组件列在 `.cfg` 配置文件中，实现不同机型固件的灵活组合与独立升级。