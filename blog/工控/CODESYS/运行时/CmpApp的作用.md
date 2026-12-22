![CmpApp工作流程](../../../../img/codesys/运行时/CmpApp工作流程.png)

**`CmpApp`（Component Application，应用程序管理组件）是 CODESYS Runtime 中专门负责管理用户 PLC 程序（IEC 61131-3 应用）的核心组件。**

如果把底层 C/C++ 编写的固件模块比作“操作系统的驱动与系统服务”，那么 **`CmpApp` 就是专门负责加载、运行、调试和销毁“用户应用程序（.app）”的进程管理器**。自动化工程师在 CODESYS IDE 里用 ST、梯形图写出来的控制逻辑，编译下载到控制器后，全权由 `CmpApp` 接管。

---

### 一、 `CmpApp` 的 5 大核心作用

1. **应用代码加载与外部符号重定位（动态链接器）**
    * 当你从 CODESYS IDE 点击“下载（Download）”时，`CmpApp` 接收编译器生成的原生机器码（Native Code）与数据段，调用 `SysMem` 为其分配可执行内存空间。
    * 如果 PLC 程序里调用了外部 C 库函数（`{attribute 'external'}`），`CmpApp` 会在加载期间自动去 `CmpMgr` 的路由表里查询对应的 `CDECL_EXT` 函数地址，并回填进 PLC 程序的跳转表中完成绑定。


2. **PLC 状态机控制（RUN / STOP / RESET）**
    * 掌控用户程序的完整运行状态切换：包括**启动（`RUN`）**、**停止（`STOP`）**、单步/断点暂停（`HALT`）以及三种复位模式：
    * **热复位（Reset Warm）**：清零普通变量，保留 `RETAIN` 掉电保持变量；
    * **冷复位（Reset Cold）**：连同 `RETAIN` 变量一起初始化为默认值；
    * **源复位（Reset Origin）**：彻底清空控制器内的应用代码、Boot 工程和持久化数据。




3. **Boot 工程管理与多应用并行**
    * **掉电自启（Boot Project）**：支持将下载的应用固化为控制器文件系统或 Flash 中的启动文件（如 `Application.app` 和 `Application.crc`）。下次控制器断电重启时，`CmpApp` 会自动校验 CRC 并加载运行，无需连接上位机。
    * **多应用隔离**：在算力较强的控制器上，`CmpApp` 支持同时加载并独立管理多个相互隔离的 IEC 应用（例如 `App_Motion` 和 `App_HMI`）。


4. **在线修改（Online Change）与掉电保持数据管理**
    * **在线修改**：当工程师在不停机的情况下修改了 ST 代码并执行“在线更改”时，`CmpApp` 会申请一块新内存放入新机器码，在两个扫描周期的间隙原子性地切换函数指针，实现无扰动热更新。
    * **掉电保持（Retain / Persistent）**：与 `CmpRetain` 配合，在检测到掉电信号或执行热复位时，负责将 `VAR RETAIN` 和 `VAR PERSISTENT` 内存区的数据刷写到 NVRAM 或 Flash 中，并在下次启动时精准恢复。


5. **广播应用生命周期事件（联动其他组件）**
    * 每当 PLC 程序即将启动、已经停止或发生异常时，`CmpApp` 都会通过事件管理器（`CmpEventMgr`）向外广播标准事件（如 `EVT_PrepareStart`、`EVT_StartDone`、`EVT_PrepareStop`、`EVT_StopDone`）。
    * 诸如 `CmpIoMgr`（I/O 管理器）或自定义驱动组件只需订阅这些事件，就能做到“PLC 一停止，驱动立刻将输出清零进入安全状态”。



---

### 二、 `CmpApp` 与 `CmpMgr` 的关系

一句话概括：**`CmpMgr` 管的是底层 C/C++ 组件（固件层），`CmpApp` 管的是上层 IEC 用户程序（应用层）；而 `CmpApp` 本身只是 `CmpMgr` 麾下的众多普通组件之一。**

#### 1. 职责边界对比

| 对比维度 | `CmpMgr`（组件管理器） | `CmpApp`（应用程序管理器） |
| --- | --- | --- |
| **层级定位** | Runtime 微内核与总调度中枢 | Runtime 的业务功能组件（平级于 `CmpIoMgr`、`CmpSchedule`） |
| **管理对象** | 底层 C/C++ 编写的系统组件与驱动（`.so` / `.dll` / 静态数组） | 自动化工程师用 ST / 梯形图编写的 PLC 工程（`.app`） |
| **API 路由职责** | 维护全局路由表，负责登记（`CMRegisterAPI`）和分发所有 C 函数指针 | 向 `CmpMgr` 查询外部库函数指针，并导出自身的状态查询接口供他人调用 |
| **生命周期驱动** | 从系统上电驱动到断电关机（`CH_INIT` $\rightarrow$ `CH_COMM_CYCLE` $\rightarrow$ `CH_EXIT`） | 仅在系统就绪后管理用户程序的下载、启停、复位与在线修改 |

#### 2. 两者在运行时的协同闭环

1. **上下级隶属关系**：控制器上电时，`CmpMgr` 最先启动，把 `CmpApp` 当作一个普通组件加载进来，依次调用它的 `ComponentEntry` $\rightarrow$ `ExportFunctions` $\rightarrow$ `ImportFunctions` $\rightarrow$ `HookFunction`。
2. **数据与接口依赖**：`CmpApp` 在 `ImportFunctions` 阶段向 `CmpMgr` 申请内存、文件和线程接口；在下载 PLC 工程时，再次向 `CmpMgr` 查询外部库支撑组件注册的 `CDECL_EXT` 函数地址，充当上层 ST 代码与底层 C 组件之间的“接线员”。
3. **退出时的保护顺序**：当系统关机或重启时，`CmpMgr` 会按照严格逆序，在销毁底层硬件驱动组件（`CH_EXIT3`）**之前**，先通知 `CmpApp` 停止所有运行中的 PLC 应用程序并注销任务（`CH_EXIT_TASKS`），防止出现“底层驱动内存已经释放，上层 ST 代码还在周期调用驱动函数”的崩溃问题。