# 一、CmpMgr、CmpApp、CmpIoMgr之间的关系

CODESYS Runtime 实现跨组件解耦的最底层本质：**用 C 函数指针表替代编译期静态链接**。

不过在具体分工上,还有**3 个细节**

---

### 1.1 真正维护“全局 API 函数表”的只有 `CmpMgr` 一个

`CmpApp` 和 `CmpIoMgr` **并不会各自维护一张全局 API 查找表**。

* **唯一的总表在 `CmpMgr` 里**：整个 Runtime 只有 `CmpMgr` 内部维护着那张全局“函数名字符串 $\rightarrow$ 函数地址”的哈希路由表。
* **`CmpApp` 和 `CmpIoMgr` 只是“存取者”**：在开机初始化阶段，它们俩和你的驱动组件一样，通过 `EXPORT_STMT` 把自己的公开函数地址**上交登记到 `CmpMgr` 的表里**；同时通过 `IMPORT_STMT` 去 **`CmpMgr` 的表里查询**自己要用的 `SysMem`、`SysTask` 等函数地址。

### 1.2 `CmpIoMgr` 和 `CmpApp` 内部维护的是“业务实例表”和“运行时状态”

如果说 `CmpMgr` 管的是**静态函数路由表**，那么 `CmpIoMgr` 和 `CmpApp` 则是**有状态的业务引擎**，它们内部维护的是动态的对象实例（类似 C++ 虚函数表或 Linux 驱动的 `file_operations`）和内存数据结构：

* **`CmpIoMgr` 内部维护的是**：
1. **驱动实例接口表（`ICmpIoDrv` 结构体指针链表）**：注意，你的 `XJ_PowerModule` 调 `IoMgrRegisterInstance` 注册进去的不是单个函数，而是一个打包了 `IoDrvUpdateConfiguration`、`IoDrvReadInputs`、`IoDrvWriteOutputs` 等一组回调函数指针的**驱动实例对象**。
2. **硬件配置树与过程映像内存**：即 `IoConfigConnector` 树形链表，以及供 IEC 程序读写的 `%I` / `%Q` 过程映像缓冲区。


* **`CmpApp` 内部维护的是**：
1. **应用程序实例表（`APPLICATION` 结构体列表）**：记录控制器里下载了几个 PLC 工程，每个工程的机器码首地址、数据段大小、当前处于 `RUN` 还是 `STOP` 状态。
2. **重定位跳转表与断点信息**：维护已绑定的外部库函数跳转地址、任务列表以及在线调试断点。



### 1.3 查表只发生一次（启动/下载期），运行期是直接指针调用

查字符串哈希表是有开销的，所以组件之间**并不会在每次调函数时都去查表**：

* **绑定期（一次性查表）**：`.m4` 工具在编译前会为每个依赖函数生成一个静态函数指针变量（例如 `static PFSYSMEMALLOCDATA pfSysMemAllocData;`）。系统启动执行 `ImportFunctions` 时，`CmpMgr` 查表一次，把真实函数地址填进这个指针变量里（PLC 下载时 `CmpApp` 填跳转表同理）。
* **运行期（零开销直调）**：代码里写 `CAL_SysMemAllocData(...)` 时，宏展开后本质上就是 `pfSysMemAllocData(...)`——**CPU 直接通过函数指针跳转执行**，完全不经过任何表查找。

---

### 一张表理清三者内存中到底存了什么

| 组件名称 | 维护的核心数据结构 | 存进去的是什么 | 什么时候被使用 |
| --- | --- | --- | --- |
| **`CmpMgr`** | **全局 API 哈希路由表** | 所有组件导出的**静态 C 函数地址**（如 `SysMemAllocData`、`IoMgrRegisterInstance`） | 系统启动 `ImportFunctions` 阶段、PLC 下载符号重定位阶段（一次性查询） |
| **`CmpIoMgr`** | **驱动实例表 + 配置树 + `%I/%Q` 内存** | 各个 `IoDrv` 注册的 **`ICmpIoDrv` 实例对象**、设备树参数节点、过程映像缓冲区 | 下载解析硬件配置时、PLC 每个扫描周期刷新输入/输出数据时 |
| **`CmpApp`** | **PLC 应用实例表（`APPLICATION`）** | 用户程序的**机器码段/数据段地址**、运行状态机（RUN/STOP）、外部符号跳转表 | 下载/在线修改程序时、PLC 周期执行 ST 逻辑及启停复位时 |