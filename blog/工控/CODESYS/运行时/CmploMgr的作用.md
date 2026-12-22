# 一、CmpIoMgr的作用

![CmpIoMgr核心工作流程](../../../../img/codesys/运行时/CmpIoMgr核心工作流程.png)

**`CmpIoMgr`（Component I/O Manager，I/O 管理器组件）是 CODESYS Runtime 中连接“上层 IEC 用户程序（`CmpApp`）”与“底层硬件/现场总线驱动（`IoDrv`）”的核心桥梁与调度中枢。**

在 CODESYS 架构中，上层的 ST/梯形图程序不直接操作底层寄存器或串口/网口驱动，底层的各类驱动组件（如 EtherCAT 主站、PROFINET 主站、板载 GPIO 或自定义 RS-485 电源模块驱动）也不直接读写 PLC 变量。双方全部通过 `CmpIoMgr` 进行**配置下发、过程映像（Process Image）隔离以及周期数据交换**。

---

### 1.1  `CmpIoMgr` 的 5 大核心作用

#### 1. 驱动实例登记与统一管理（建立驱动花名册）

系统中可能同时存在十几种不同的总线和板载驱动。每个硬件驱动组件在初始化阶段（通常在 `CH_INIT2` 或 `CH_INIT3`）调用 `CAL_IoMgrRegisterInstance`（或 `IoDrvRegisterInstance2`），向 `CmpIoMgr` 提交自己的驱动接口函数表（`ICmpIoDrv` 实例指针，包含配置、扫描、读写、诊断等回调）。`CmpIoMgr` 将所有驱动统一登记管理，成为整个控制器 I/O 系统的唯一入口。

#### 2. 硬件配置树分发（匹配设备树与具体驱动）

当用户在 CODESYS IDE 中编译并下载工程时，设备树里配置的所有主从站连接器（`Connector`）和参数（如 `ParameterId="3001"`）会被打包成二进制配置块随应用下发：

* `CmpIoMgr` 将其还原为内存中的 `IoConfigConnector` 树形链表。
* 遍历链表中的每个节点，根据节点上的 **`moduleType`**（例如 `105` 主站、`106` 电源模块）找到对应注册的 `IoDrv` 驱动，随后调用该驱动的 **`IoDrvUpdateConfiguration`** 回调，把属于它的配置节点和参数链表交过去。

#### 3. 过程映像隔离与周期 I/O 刷新（核心数据通道）

为了保证 IEC 实时任务高速运行而不被慢速硬件通信拖垮，`CmpIoMgr` 在内存中开辟了**过程映像区（Process Image）**，并在工程加载时通过 **`IoDrvUpdateMapping`** 建立“IEC 变量地址”与“驱动缓冲区偏移”之间的映射关系。

在 PLC 进入 `RUN` 状态后的**每一个扫描周期**，`CmpIoMgr` 会协同任务调度器（`CmpSchedule`）严格按以下三步节拍调度：

```text
[每个 IEC 任务扫描周期开始]
  1. 读输入：CmpIoMgr 调用驱动的 IoDrvReadInputs()
            ──► 驱动把硬件最新采集值填入“输入过程映像区”
  2. 跑逻辑：IEC 任务执行用户的 ST / 梯形图代码
            ──► 全程直接读写内存中的过程映像变量（速度极快，与硬件解耦）
  3. 写输出：CmpIoMgr 调用驱动的 IoDrvWriteOutputs()
            ──► 驱动从“输出过程映像区”取出计算结果，下发给物理硬件

```

#### 4. 在线设备扫描与状态诊断路由（对接 IDE 界面）

* **在线扫描**：当你在 CODESYS IDE 中右键主站点击“扫描设备（Scan Devices）”时，通信服务将请求交给 `CmpIoMgr`，`CmpIoMgr` 调用对应驱动的 **`IoDrvScanModules`** 回调去现场探测物理槽位，再把扫到的 `IoConfigConnector` 列表层层回传给 IDE 渲染出设备树。
* **状态诊断**：IDE 设备树中节点旁边的“绿色运行三角”、“黄色警告感叹号”或“红色总线故障”图标，也是由 `CmpIoMgr` 周期性调用驱动的 **`IoDrvGetModuleDiagnosis`** 获取状态字后反馈给上位机的。

#### 5. 总线周期同步与停机安全保护

* **驱动总线周期**：对于在 XML 中声明了 `needsBusCycle="true"` 的主站驱动，`CmpIoMgr` 会在每个周期末触发 **`IoDrvStartBusCycle`**，通知主站将打包好的输出帧正式发送上总线。
* **安全清零联动**：`CmpIoMgr` 订阅了 `CmpApp` 的状态事件。一旦 PLC 程序切换到 `STOP`、遇到断点暂停或发生致命异常，`CmpIoMgr` 会立刻接管输出过程映像区，将其安全清零（或置为安全默认值）并通知驱动写回硬件，防止设备失控。

---

### 1.2 全局视角：`CmpMgr`、`CmpApp` 与 `CmpIoMgr` 的三角协作

把这三个最核心的系统组件放在一起，就能看清整个 CODESYS Runtime 的分工边界：

| 组件名称 | 角色定位 | 核心关注点 | 典型交互动作 |
| --- | --- | --- | --- |
| **`CmpMgr`** | **底层总管家** | C/C++ 组件的加载、全局函数指针路由、系统启停状态机 | 加载 `CmpApp`、`CmpIoMgr` 和自定义 `IoDrv` 组件，驱动 `CH_INIT` ~ `CH_EXIT`。 |
| **`CmpApp`** | **应用大管家** | 用户 PLC 程序（`.app`）的下载、机器码运行、启停复位 | 通知 `CmpIoMgr`：“新工程下载好了，快把配置和 I/O 映射分发给各个驱动。” |
| **`CmpIoMgr`** | **I/O 大管家** | 硬件拓扑配置、过程映像内存区、所有 `IoDrv` 驱动的周期调度 | 拿着 `CmpApp` 给的配置树找到对应 `IoDrv`，每周期调度 `ReadInputs` / `WriteOutputs`。 |

---

### 1.3 对开发自定义 `IoDrv` 组件的直接指导意义

理解了 `CmpIoMgr` 的工作方式，你在编写 `IoDrv` 驱动组件（如 `XJ_PowerModule`）时，就能清楚每个标准接口该写什么、不该写什么：

* **`IoDrvUpdateConfiguration`**：只管认领属于自己 `moduleType` 的连接器，用 `CAL_IoMgrConfigGetParameter` 把配置参数读出来存进本地槽位上下文，**不要在这里做耗时的循环通信**。
* **`IoDrvReadInputs` / `IoDrvWriteOutputs**`：它们是在**高实时性的 IEC 任务线程里同步被 `CmpIoMgr` 调用的**，代码里只能做快速的**内存拷贝（`memcpy`）**（与后台线程维护的共享缓冲区交换数据），**绝对不能在里面直接调阻塞式的串口/网络读写函数**，否则会直接导致 PLC 任务周期超时（Watchdog Exception）。
* **`IoDrvScanModules`**：专门用于响应 IDE 的在线扫描请求，在这里触发底层总线的物理槽位探测并组装返回结果即可。

# 二、IoDrv是什么

**`IoDrv`（I/O Driver，即实现 `ICmpIoDrv` 标准接口的 I/O 驱动程序）是 CODESYS Runtime 中直接与物理硬件、板载外设或现场总线打交道的底层执行单元。**

在 CODESYS 架构中，它位于 **`CmpIoMgr`（I/O 管理器）之下、物理硬件/操作系统驱动（如 Linux 的 `/dev/ttyS*`、Socket、SPI/GPIO）之上**。无论是官方的 EtherCAT 主站、PROFINET 主站，还是厂商自研的 RS-485 电源模块驱动（如 `XJ_PowerModule`），本质上都是遵循同一套 `ICmpIoDrv` 接口规范编写的 C 语言组件。

---

### 2.1 `IoDrv` 的 5 大核心作用

#### 1. 屏蔽底层硬件与协议差异（硬件抽象）

上层的 `CmpIoMgr` 和 PLC 应用程序不关心底层走的是以太网、RS-485 串口还是 PCIe 总线。`IoDrv` 负责封装所有与具体硬件相关的组帧、校验、超时重试和寄存器读写逻辑，向上只暴露统一的内存字节块（过程映像）和标准状态标志。

#### 2. 接收并消化设备树配置（`IoDrvUpdateConfiguration`）

当 PLC 工程下载或重启时，`CmpIoMgr` 会把从 `.devdesc.xml` 编译出来的配置树交给 `IoDrv`。`IoDrv` 在此环节完成三件事：

* 按 `moduleType`（如 `105`、`106`）认领属于自己管辖的连接器节点；
* 通过 `CAL_IoMgrConfigGetParameter` 提取用户在 IDE 界面设置的参数（如 `ParameterId="3001"`）；
* 初始化对应物理槽位的运行时上下文结构体（如分配缓冲区、绑定机型与协议操作表）。

#### 3. 建立变量映射并驱动周期数据交换（核心数据通道）

* **建立映射（`IoDrvUpdateMapping`）**：在工程加载阶段，将设备树中定义好的输入/输出通道（`Channel`）与 PLC 内存中的过程映像（Process Image）地址指针一一绑定。
* **周期刷新（`IoDrvReadInputs` / `IoDrvWriteOutputs` / `IoDrvStartBusCycle`）**：在 PLC 处于 `RUN` 状态时的每个扫描周期，由 `CmpIoMgr` 按节拍调用，将底层采集到的最新输入数据送入 PLC 内存，并将 PLC 计算出的输出指令下发给物理设备。

#### 4. 执行在线总线扫描（`IoDrvScanModules`）

当工程师在 CODESYS IDE 中右键主站点击“扫描设备（Scan Devices）”时，指令最终会落到 `IoDrv` 的 `IoDrvScanModules` 回调上。`IoDrv` 现场向物理总线发送探测报文，识别出各个槽位实际插接的硬件型号与固件版本，然后组装成标准的 `IoConfigConnector` 列表返回给 `CmpIoMgr`，由 IDE 自动还原出设备树。

#### 5. 上报模块健康状态与故障诊断（`IoDrvGetModuleDiagnosis`）

CODESYS IDE 左侧设备树节点旁边的**绿色运行图标、黄色感叹号或红色总线错误图标**，其状态源头就是 `IoDrv`：

* `CmpIoMgr` 会周期性调用 `IoDrvGetModuleDiagnosis`，读取驱动维护的状态位（如 `NDSTATE_RUNNING`、`NDSTATE_ERROR`、`NDSTATE_NOT_CONFIGURED`）。
* 遇到具体业务故障（如从站掉线、内部错误位图异常）时，`IoDrv` 还会配合 `CAL_LogDiagnosis2` 将标准化的错误码推送到系统诊断与 Web 界面中。

---

### 2.2 `ICmpIoDrv` 核心标准接口一览

开发一个标准 `IoDrv` 组件，核心工作就是实现 `ICmpIoDrv` 接口表中的以下关键回调函数，并向 `CmpIoMgr` 注册：

| 接口函数 | 触发时机 | 核心职责与实现要点 |
| --- | --- | --- |
| **`IoDrvCreate`** | `CmpIoMgr` 创建驱动实例时 | 分配驱动主对象内存，初始化内部句柄与锁资源。 |
| **`IoDrvDelete`** | 系统退出或卸载驱动时 | 释放驱动占用的内存、关闭打开的串口/网络描述符。 |
| **`IoDrvUpdateConfiguration`** | 下载工程、复位或初始化配置树时 | 遍历 `pConnectorList`，匹配 `moduleType` 认领节点，读取参数并初始化槽位上下文。 |
| **`IoDrvUpdateMapping`** | 配置树解析完成后、进入运行前 | 遍历 `Connector` 下的 `Channel` 列表，记录各通道在过程映像区的内存指针与位偏移。 |
| **`IoDrvReadInputs`** | **每个 IEC 任务扫描周期开始前** | 将驱动后台缓冲区中的最新输入数据拷贝到输入过程映像区（**必须非阻塞、极快完成**）。 |
| **`IoDrvWriteOutputs`** | **每个 IEC 任务扫描周期结束后** | 从输出过程映像区取出 PLC 计算结果，写入驱动发送缓冲区（**必须非阻塞、极快完成**）。 |
| **`IoDrvStartBusCycle`** | 所有输出写入完成后（需开启 `needsBusCycle`） | 触发一帧总线周期发送（多用于 EtherCAT、PROFINET 等需要周期同步帧的主站）。 |
| **`IoDrvScanModules`** | 用户在 IDE 点击“扫描设备”时 | 主动探测物理总线/槽位，构造并返回包含 `Type`/`Id`/`Version` 的子模块列表。 |
| **`IoDrvGetModuleDiagnosis`** | IDE 在线监控或系统周期轮询状态时 | 更新当前连接器的状态标志（在线/掉线/配置不匹配/存在故障），驱动界面状态灯刷新。 |

---

### 2.3 工程落地时的双线程解耦架构

在实际编写 `IoDrv` 组件（尤其是通过 RS-485 串口、TCP/IP 等存在毫秒级延迟的通信驱动）时，有一个必须遵守的工程铁律：**绝对不能在 `IoDrvReadInputs` / `IoDrvWriteOutputs` 中直接执行阻塞式的硬件收发**，因为这两个函数是在高实时性的 IEC 任务线程里同步调用的，一旦阻塞就会触发看门狗超时（Watchdog Exception）。

标准做法是将 `IoDrv` 内部拆分为“前台快路径”**与**“后台通信线程”**两半，中间通过带互斥锁（或无锁双缓冲）的**共享数据区隔离：

```text
  [IEC 实时任务线程 (CmpSchedule / CmpIoMgr)]
        │  每周期调用 IoDrvReadInputs() / IoDrvWriteOutputs()
        ▼  (微秒级内存拷贝 memcpy，绝不等待硬件)
 ┌─────────────────────────────────────────────┐
 │         共享槽位上下文 (Slot Context)         │
 │  • 输入数据镜像 (电压/电流/错误位图/在线状态)   │
 │  • 输出指令镜像 (阈值设置/控制字)              │
 └─────────────────────────────────────────────┘
        ▲  (加锁更新采集结果 / 读取待下发指令)
        │  独立后台轮询循环 (SysTask 创建的线程)
  [IoDrv 后台通信线程 (PowerModuleApp / Proto)]
        │  执行阻塞式串口/总线事务 + 超时重试 + 帧校验
        ▼
  [物理硬件 (/dev/ttyS9 / 现场总线)]

```

* **前台 `IoDrv` 回调**只和内存里的“共享槽位上下文”打交道，保证无论总线是否掉线、重传多少次，IEC 任务的扫描周期始终稳定；
* **后台 `SysTask` 线程**只和物理总线打交道，负责轮询从站、处理丢帧重试、维护掉线计数，并把解析好的干净数据刷入共享区供前台取用。