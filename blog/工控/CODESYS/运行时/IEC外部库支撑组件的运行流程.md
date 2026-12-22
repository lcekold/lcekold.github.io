![IEC外部库支撑组件运行流程](../../../../img/codesys/运行时/IEC外部库支撑组件运行流程图.png)

IEC 外部库支撑组件的完整运行，本质上是 **CODESYS IDE（IEC 库）**、**组件管理器（`CmpMgr`）**、**应用程序管理器（`CmpApp`）** 与 **底层 C 组件** 四方配合的过程。

从编写代码到 PLC 真正调通函数，整个运行流程严格分为以下 **5 个阶段**：

---

### 一、 开发与编译期：立下“双边契约”

在代码真正跑起来之前，上层 IEC 库与底层 C 组件必须基于同一份接口签名达成约定：

1. **上层 IEC 库（`.library`）声明外部符号**
在 CODESYS IDE 中创建函数或功能块时，加上 `{attribute 'external'}` 编译属性，并只写声明、不写 ST 实现体。这相当于告诉编译器：“这个函数的真实代码不在 PLC 工程里，下载时去控制器底层找。”
2. **底层 C 组件（`.m4` $\rightarrow$ `.h` $\rightarrow$ `.c`）生成桥接包装**
在组件的 `Itf.m4` 中使用 `DEF_API` 声明同名接口。编译前 `.m4` 工具会自动生成两样东西：
* **传参结构体**（如 `tagmyadd_struct`）：按 PLC 虚拟机的内存对齐规则，把所有输入参数和返回值打包在一起。
* **外部入口包装函数**（如 `void CDECL CDECL_EXT myadd(myadd_struct *p)`）：负责接收结构体指针、拆解参数并调用你写的纯 C 核心逻辑。



---

### 二、 控制器上电启动期：组件“上架”，等待认领

控制器通电启动、但尚未运行任何 PLC 用户程序时，IEC 外部库支撑组件与普通组件一样，完全由 `CmpMgr` 驱动完成启动：

1. **进门报到（`ComponentEntry`）**：`CmpMgr` 加载该组件（动态库 `.so`/`.dll` 或静态固件数组），获取它的 `ExportFunctions`、`ImportFunctions` 和 `HookFunction` 指针。
2. **接口上架（`ExportFunctions`）**：组件执行 `EXPORT_STMT` 宏，将上一步生成的 `myadd` 包装函数地址连同函数名 `"myadd"`、版本号一起登记到 `CmpMgr` 的全局路由表中。此时函数已经摆上货架，随时等待外部认领。
3. **自身初始化（`ImportFunctions` 与 `HookFunction`）**：组件从 `CmpMgr` 获取自己所需的系统服务（如 `SysMem`、`SysTask`、`SysCom`），并依次走完 `CH_INIT` $\rightarrow$ `CH_INIT2` $\rightarrow$ `CH_INIT3` 完成底层硬件或工作线程的初始化。

---

### 三、 PLC 程序下载期：`CmpApp` 充当红娘完成“接线”

当你在 CODESYS IDE 中编译包含该 `.library` 的 PLC 工程并点击“登录/下载”时，触发动态链接过程：

1. **编译生成未定址引用**：IDE 编译器将 ST 代码中调用外部函数的位置，编译成一条带有目标函数名（`"myadd"`）和接口校验码的未绑定符号记录，随应用代码一起下发给控制器。
2. **按名索骥查路由表**：控制器端的 `CmpApp` 组件在加载 PLC 应用时，扫描到这条外部符号引用，立即向 `CmpMgr` 发起查询（底层调用 `CMGetAPI`）：“路由表里是否存在名为 `myadd` 且版本匹配的接口？”
* **若组件未加载或版本不符**：`CmpMgr` 返回失败，`CmpApp` 立刻中断加载，IDE 弹出经典的 **`Unresolved reference: 'myadd'`** 报错。
* **若匹配成功**：`CmpMgr` 将 `myadd` 函数在内存中的真实入口地址返回给 `CmpApp`。


3. **回填跳转表（重定位）**：`CmpApp` 将拿到的真实内存地址写入 PLC 应用的机器码跳转表中。至此，上层 ST 代码与底层 C 函数之间的调用通路彻底打通。

---

### 四、 PLC 周期运行期：参数打包与 CPU 直接跳转

PLC 切换到 `RUN` 状态后，IEC 任务按设定周期（如 10 ms）执行 ST 代码。每当运行到外部库调用语句（例如 `nResult := MyAdd(10, 20);`）时，底层执行流如下：

```text
[PLC IEC 任务 (ST 代码)]
   │  1. 在栈/数据区分配 myadd_struct，填入 a = 10, b = 20
   │  2. 查跳转表，CPU 直接跳转到 C 函数地址（不再经过 CmpMgr）
   ▼
[C 支撑组件: void CDECL_EXT myadd(myadd_struct *p)]
   │  3. 拆包提取参数：p->a (10), p->b (20)
   │  4. 执行纯 C 业务逻辑（如计算求和、操作驱动或读取线程缓存）
   │  5. 将返回值写入结果槽位：p->MyAdd = 30
   ▼
[PLC IEC 任务 (ST 代码)]
      6. 函数返回，ST 代码从结构体中取出 30 赋值给 nResult，继续执行下一行

```

**这一阶段有两个关键性能特征**：

* **零路由开销**：地址绑定已在下载阶段一次性完成，运行期每次调用都是 CPU 级别的直接函数跳转，不经过 `CmpMgr` 查表转发。
* **实时性红线**：由于 `myadd` 是在 IEC 任务的线程上下文中同步执行的，如果底层 C 逻辑涉及慢速总线通信或文件读写，**严禁在 `myadd` 内部阻塞等待**，而应当在后台 `SysTask` 线程中异步完成操作，`myadd` 仅负责读写共享内存缓冲区并立即返回状态。

---

### 五、 停止与关机退场期：状态分离与逆序释放

在运行结束阶段，**PLC 应用停止**与**控制器整机关闭**走的是两条互不干扰的清理路径：

* **仅停止或重新下载 PLC 程序**：`CmpApp` 卸载旧应用并销毁其跳转表，但底层的 C 支撑组件依然驻留在 `CmpMgr` 中保持运行。如果组件内部申请了与特定 PLC 应用绑定的资源，通常会通过订阅 `CmpApp` 的 `EVT_PrepareStop` / `EVT_ExitDone` 事件来进行清理重置。
* **控制器断电或退出 Runtime**：`CmpMgr` 接管退场流程，先通知 `CmpApp` 停止所有 IEC 任务（`CH_EXIT_TASKS`），确保不会再有任何 ST 代码跳入 C 函数后，再按照 `CH_EXIT3` $\rightarrow$ `CH_EXIT2` $\rightarrow$ `CH_EXIT` 的逆序通知支撑组件销毁线程、关闭硬件并从全局路由表中注销接口。