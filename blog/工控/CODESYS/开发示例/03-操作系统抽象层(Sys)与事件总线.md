这一阶段的例程我们构建一个贴近实际工业控制器开发的综合组件 **`CmpWorkerDemo`**。它将以下 5 个核心系统服务串成一条完整链路：

1. **`CmpSettings`**：上电时从 `CODESYSControl.cfg` 读取自定义采样周期参数；
2. **`SysMem`**：在堆上动态申请与释放组件上下文结构体；
3. **`SysSem`**：创建互斥信号量，保护前后台并发访问的共享状态；
4. **`CmpEventMgr`**：订阅 `CmpApp` 发出的 `EVT_PrepareStart` 和 `EVT_PrepareStop` 事件，实时感知 PLC 的启停切换；
5. **`SysTask`**：拉起后台工作线程周期运行，并在关机时执行安全优雅退出。

---

### 一、 `CmpWorkerDemoDep.m4`（声明系统层与事件总线依赖）

这里需要引入 `Sys*` 抽象层接口、事件管理器接口，以及作为事件发布方的 `CmpAppItf.m4`（为了获取 `EVT_PrepareStart` 等事件 ID 宏定义）：

```m4
SET_COMPONENT_NAME(`CmpWorkerDemo')
COMPONENT_SOURCES(`CmpWorkerDemo.c')

COMPONENT_VERSION(`0x03051100')
COMPONENT_VENDOR(`MyVendor')
COMPONENT_ID(`0x2020')

/* 引入所需接口定义 */
USE_ITF(`CmpLogItf.m4')
USE_ITF(`CmpSettingsItf.m4')
USE_ITF(`SysMemItf.m4')
USE_ITF(`SysTaskItf.m4')
USE_ITF(`SysSemItf.m4')
USE_ITF(`CmpEventMgrItf.m4')
USE_ITF(`CmpAppItf.m4')

/* 声明强依赖的跨平台系统函数 */
REQUIRED_IMPORTS(
    LogAdd,
    SettgGetIntValue,
    SysMemAllocData,
    SysMemFreeData,
    SysTaskCreate2,
    SysTaskResume,
    SysTaskWaitSleep,
    SysTaskCheckExit,
    SysTaskSetExit,
    SysTaskJoin,
    SysTaskDestroy,
    SysSemCreate,
    SysSemEnter,
    SysSemLeave,
    SysSemDelete,
    EventOpen,
    EventClose,
    EventRegisterCallbackFunction,
    EventUnregisterCallbackFunction
)

```

---

### 二、 `CmpWorkerDemo.c`（多线程、同步锁与事件订阅实现）

```c
#include "CmpStd.h"
#include "CmpWorkerDemoDep.h"

USE_STMT

/* 组件共享上下文（由 SysMem 动态分配，由 SysSem 保护并发访问） */
typedef struct {
    RTS_HANDLE hSem;            /* 互斥信号量句柄 */
    RTS_HANDLE hTask;           /* 后台工作线程句柄 */
    RTS_HANDLE hEvtStart;       /* EVT_PrepareStart 事件句柄 */
    RTS_HANDLE hEvtStop;        /* EVT_PrepareStop 事件句柄 */
    RTS_I32    nIntervalMs;     /* 从 cfg 读取的轮询周期 (ms) */
    RTS_BOOL   bPlcRunning;     /* 当前 PLC 是否处于 RUN 状态 */
    RTS_UI32   ulWorkTicks;     /* 后台累计工作次数 */
} WorkerContext;

static WorkerContext *s_pCtx = NULL;

/**
 * 1. 事件总线回调函数：当 IDE 点击 Start / Stop 时由 CmpApp 同步触发
 */
static void CDECL OnAppStateEvent(EventParam *pEventParam)
{
    if (pEventParam == NULL || s_pCtx == NULL)
        return;

    /* 进入临界区修改共享状态标志 */
    CAL_SysSemEnter(s_pCtx->hSem);

    if (pEventParam->EventId == EVT_PrepareStart)
    {
        s_pCtx->bPlcRunning = TRUE;
        s_pCtx->ulWorkTicks = 0;
        CAL_LogAdd(STD_LOGGER, COMPONENT_ID, LOG_INFO, ERR_OK, 0,
                   "[WorkerDemo] Event -> PLC START detected! Background worker activated.");
    }
    else if (pEventParam->EventId == EVT_PrepareStop)
    {
        s_pCtx->bPlcRunning = FALSE;
        CAL_LogAdd(STD_LOGGER, COMPONENT_ID, LOG_INFO, ERR_OK, 0,
                   "[WorkerDemo] Event -> PLC STOP detected! Total ticks = %u",
                   s_pCtx->ulWorkTicks);
    }

    CAL_SysSemLeave(s_pCtx->hSem);
}

/**
 * 2. 后台工作线程（运行在独立的 OS 线程中，不阻塞 IEC 实时任务）
 */
static void CDECL WorkerTaskRoutine(SYS_TASK_PARAM *ptp)
{
    WorkerContext *pCtx = (WorkerContext *)ptp->pParam;

    CAL_LogAdd(STD_LOGGER, COMPONENT_ID, LOG_INFO, ERR_OK, 0,
               "[WorkerDemo] SysTask thread started (interval = %d ms).", pCtx->nIntervalMs);

    /* 标准线程循环：每次循环必须检查 SysTaskCheckExit 退出标志 */
    while (!CAL_SysTaskCheckExit(ptp->hTask))
    {
        CAL_SysSemEnter(pCtx->hSem);
        if (pCtx->bPlcRunning)
        {
            pCtx->ulWorkTicks++;
            /* 每累计 10 次打印一条心跳日志，避免刷屏 */
            if ((pCtx->ulWorkTicks % 10) == 0)
            {
                CAL_LogAdd(STD_LOGGER, COMPONENT_ID, LOG_INFO, ERR_OK, 0,
                           "[WorkerDemo] Running... work ticks = %u", pCtx->ulWorkTicks);
            }
        }
        CAL_SysSemLeave(pCtx->hSem);

        /* 跨平台线程休眠，让出 CPU 时间片 */
        CAL_SysTaskWaitSleep(ptp->hTask, (RTS_UI32)pCtx->nIntervalMs);
    }

    CAL_LogAdd(STD_LOGGER, COMPONENT_ID, LOG_INFO, ERR_OK, 0,
               "[WorkerDemo] SysTask thread exiting cleanly.");
}

DLL_DECL int CDECL ComponentEntry(INIT_STRUCT *pInitStruct)
{
    pInitStruct->CmpId = COMPONENT_ID;
    pInitStruct->pfExportFunctions = ExportFunctions;
    pInitStruct->pfImportFunctions = ImportFunctions;
    pInitStruct->pfGetVersion = CmpGetVersion;
    pInitStruct->pfHookFunction = HookFunction;
    pInitStruct->pfCreateInstance = NULL;
    pInitStruct->pfDeleteInstance = NULL;

    s_pfCMRegisterAPI = pInitStruct->pfCMRegisterAPI;
    s_pfCMRegisterAPI2 = pInitStruct->pfCMRegisterAPI2;
    s_pfCMGetAPI = pInitStruct->pfCMGetAPI;
    s_pfCMGetAPI2 = pInitStruct->pfCMGetAPI2;
    s_pfCMCallHook = pInitStruct->pfCMCallHook;
    s_pfCMRegisterClass = pInitStruct->pfCMRegisterClass;
    s_pfCMCreateInstance = pInitStruct->pfCMCreateInstance;

    return ERR_OK;
}

static int CDECL ExportFunctions(void)
{
    EXPORT_STMT;
    return ERR_OK;
}

static int CDECL ImportFunctions(void)
{
    IMPORT_STMT;
    return ERR_OK;
}

static RTS_UI32 CDECL CmpGetVersion(void)
{
    return CMP_VERSION;
}

/**
 * 3. 分阶段初始化与逆序资源回收（重点观察各资源的创建与销毁时机）
 */
static RTS_RESULT CDECL HookFunction(RTS_UI32 ulHook, RTS_UINTPTR ulParam1, RTS_UINTPTR ulParam2)
{
    RTS_RESULT res = ERR_OK;

    switch (ulHook)
    {
        case CH_INIT:
        {
            /* 阶段1：分配堆内存、读取配置文件、创建互斥锁 */
            s_pCtx = (WorkerContext *)CAL_SysMemAllocData(COMPONENT_NAME, sizeof(WorkerContext), &res);
            if (s_pCtx == NULL)
                return ERR_NOMEMORY;

            memset(s_pCtx, 0, sizeof(WorkerContext));
            s_pCtx->hEvtStart = RTS_INVALID_HANDLE;
            s_pCtx->hEvtStop  = RTS_INVALID_HANDLE;
            s_pCtx->hTask     = RTS_INVALID_HANDLE;

            /* 从 CODESYSControl.cfg 读取 [CmpWorkerDemo] IntervalMs，默认 500ms */
            CAL_SettgGetIntValue(COMPONENT_NAME, "IntervalMs", &s_pCtx->nIntervalMs, 500, 0);
            if (s_pCtx->nIntervalMs < 50)
                s_pCtx->nIntervalMs = 50;

            s_pCtx->hSem = CAL_SysSemCreate(&res);
            break;
        }

        case CH_INIT2:
        {
            /* 阶段2：此时 CmpApp 已在 CH_INIT 中注册好事件，可以安全打开并订阅 */
            if (s_pCtx != NULL)
            {
                s_pCtx->hEvtStart = CAL_EventOpen(EVT_PrepareStart, CMPID_CmpApp, &res);
                if (s_pCtx->hEvtStart != RTS_INVALID_HANDLE)
                    CAL_EventRegisterCallbackFunction(s_pCtx->hEvtStart, OnAppStateEvent, 0);

                s_pCtx->hEvtStop = CAL_EventOpen(EVT_PrepareStop, CMPID_CmpApp, &res);
                if (s_pCtx->hEvtStop != RTS_INVALID_HANDLE)
                    CAL_EventRegisterCallbackFunction(s_pCtx->hEvtStop, OnAppStateEvent, 0);
            }
            break;
        }

        case CH_INIT3:
        {
            /* 阶段3：所有事件和锁均已就绪，最后拉起后台线程并唤醒运行 */
            if (s_pCtx != NULL)
            {
                s_pCtx->hTask = CAL_SysTaskCreate2(
                    "WorkerDemoTask",
                    0,
                    WorkerTaskRoutine,
                    s_pCtx,
                    TASKPRIO_NORMAL_BASE,
                    0,      /* 非周期自由循环任务，内部自行 Sleep */
                    0,      /* 使用默认栈大小 */
                    NULL,
                    &res
                );
                if (s_pCtx->hTask != RTS_INVALID_HANDLE)
                    CAL_SysTaskResume(s_pCtx->hTask);
            }
            break;
        }

        case CH_EXIT3:
        {
            /* 逆序退场第1步：先停止后台线程，再注销事件回调（防止线程还在跑就把资源删了） */
            if (s_pCtx != NULL)
            {
                if (s_pCtx->hTask != RTS_INVALID_HANDLE)
                {
                    CAL_SysTaskSetExit(s_pCtx->hTask);
                    CAL_SysTaskJoin(s_pCtx->hTask, 2000); /* 最多等 2 秒让线程安全退出 */
                    CAL_SysTaskDestroy(s_pCtx->hTask);
                    s_pCtx->hTask = RTS_INVALID_HANDLE;
                }

                if (s_pCtx->hEvtStart != RTS_INVALID_HANDLE)
                {
                    CAL_EventUnregisterCallbackFunction(s_pCtx->hEvtStart, OnAppStateEvent);
                    CAL_EventClose(s_pCtx->hEvtStart);
                    s_pCtx->hEvtStart = RTS_INVALID_HANDLE;
                }

                if (s_pCtx->hEvtStop != RTS_INVALID_HANDLE)
                {
                    CAL_EventUnregisterCallbackFunction(s_pCtx->hEvtStop, OnAppStateEvent);
                    CAL_EventClose(s_pCtx->hEvtStop);
                    s_pCtx->hEvtStop = RTS_INVALID_HANDLE;
                }
            }
            break;
        }

        case CH_EXIT:
        {
            /* 逆序退场最后一步：销毁信号量并释放堆内存 */
            if (s_pCtx != NULL)
            {
                if (s_pCtx->hSem != RTS_INVALID_HANDLE)
                    CAL_SysSemDelete(s_pCtx->hSem);

                CAL_SysMemFreeData(COMPONENT_NAME, s_pCtx);
                s_pCtx = NULL;
            }
            break;
        }

        default:
            break;
    }

    return ERR_OK;
}

```

---

### 三、 配置文件与验证操作步骤

1. **在 `CODESYSControl.cfg` 中挂载组件并添加自定义配置段**：
```ini
[ComponentManager]
; ... 原有组件 ...
Component.14=CmpWorkerDemo

[CmpWorkerDemo]
IntervalMs=200

```


2. **重启 Runtime 并打开 IDE 观察现象**：
* 刚启动 Runtime 且 PLC 处于 `STOP` 状态时，后台线程虽然已创建（打印 `SysTask thread started (interval = 200 ms)`），但因为 `bPlcRunning == FALSE`，计数器处于静默待命状态。
* 在 IDE 中下载任意工程并点击 **Start（F5）**：`OnAppStateEvent` 立刻捕获 `EVT_PrepareStart`，日志输出 `PLC START detected!`，后台线程每隔 2 秒（10 个 200ms 周期）打印一次 `Running... work ticks = 10 / 20 / 30...`。
* 点击 **Stop（Shift+F8）**：`OnAppStateEvent` 捕获 `EVT_PrepareStop`，打印最终累计次数并挂起后台计数。



---

### 四、 第二阶段必须牢记的 3 条工程铁律

1. **订阅事件必须在 `CH_INIT2` 之后**：事件发布方（如 `CmpApp`）通常在 `CH_INIT` 阶段才调用 `EventCreate` 创建事件对象。如果在 `CH_INIT` 就急着调 `EventOpen`，大概率会因为对方还没创建好而返回 `RTS_INVALID_HANDLE`。
2. **创建资源的顺序与销毁顺序必须严格镜像**：遵循 **`分配内存/锁（CH_INIT）` $\rightarrow$ `订阅事件（CH_INIT2）` $\rightarrow$ `启动线程（CH_INIT3）**` 的初始化顺序；关机时则按 **`停线程（CH_EXIT3）` $\rightarrow$ `退订事件（CH_EXIT3）` $\rightarrow$ `删锁/释放内存（CH_EXIT）**` 逆序清理，绝不能在线程还活着的时候删信号量。
3. **后台线程循环里必须保留 `SysTaskCheckExit` + 休眠**：如果 `while` 循环里既不调 `SysTaskWaitSleep` 也不等信号量，该线程会 100% 占满一个 CPU 核心，导致同核上的实时 IEC 任务饿死或触发看门狗复位。

# 问：Codesys事件总线是指什么

在 CODESYS Runtime 里，**“事件总线（Event Bus）”并不是一根物理硬件总线，而是由系统核心组件 `CmpEventMgr`（事件管理器）实现的一套软件层面的“发布-订阅（Pub-Sub）”回调分发机制**。

你可以把它理解成 Runtime 内部的“广播电台”**：用来解决组件之间**“一对多状态通知”的解耦问题。

---

### 一、 为什么有了 `CmpMgr` 的函数调用，还需要“事件总线”？

之前我们聊的 `CAL_Xxx()` 函数调用，是“点对点主动调用”（调用方必须明确知道接收方是谁，并导入它的接口）。但在很多场景下，发布消息的组件根本不知道、也不应该知道谁在关心它的状态变化：

* **痛点场景**：当用户在 IDE 里点击 **Stop（停止 PLC）** 时，`CmpApp` 需要通知系统里所有相关的模块——`CmpIoMgr` 要清零物理输出、`CmpSchedule` 要暂停任务、`CmpRetain` 要保存掉电数据、你写的 `CmpWorkerDemo` 要停止后台采集。
* **如果不用事件总线**：`CmpApp` 就必须在源码里写死调用这一长串组件的停止函数。以后每多一个第三方驱动组件，`CmpApp` 源码就得改一次，这在微内核架构里是绝对不允许的。
* **引入事件总线后**：`CmpApp` 只需要在状态变化时向 `CmpEventMgr` 喊一嗓子“我要停止了（`EVT_PrepareStop`）”，至于有几个组件在听、分别要干什么，`CmpApp` 完全不管。

---

### 二、 底层是如何实现的？（本质还是函数指针链表）

`CmpEventMgr` 的底层实现非常纯粹，本质上就是为每一个事件维护了一张**回调函数指针链表**，整个生命周期分为 3 步：

```text
[发布方: CmpApp]                              [事件总线: CmpEventMgr]                         [订阅方们]
1. EventCreate(EVT_PrepareStart) ─────────▶ 创建事件节点 & 初始化空链表
                                                       ▲
                                                       │ 2. EventOpen + RegisterCallback
                                                       ├───────────────────────────── [订阅方 A: CmpIoMgr]
                                                       ├───────────────────────────── [订阅方 B: 你的驱动组件]
                                                       │
3. EventPost(EVT_PrepareStart)   ─────────▶ 遍历链表，依次同步执行回调 ──────────────▶ 触发 OnAppStateEvent()

```

1. **建频道（发布方在 `CH_INIT` 阶段调用 `EventCreate`）**
* 发布方（比如 `CmpApp`）向 `CmpEventMgr` 申请创建一个事件（由 `EventId` + `CmpId` 唯一标识），`CmpEventMgr` 在内存中分配一个事件控制块，挂上一条空的回调函数链表。


2. **调频收听（订阅方在 `CH_INIT2` 阶段调用 `EventOpen` + `EventRegisterCallbackFunction`）**
* 任何感兴趣的其他组件（甚至上层 PLC 的 ST 程序），只要拿到这个事件句柄，就可以把自己的处理函数指针（比如上一节例程里的 `OnAppStateEvent`）注册进这条链表里。


3. **广播通知（状态变化时发布方调用 `EventPost` / `EventPost2`）**
* 当事件真正发生时，发布方调用 `CAL_EventPost` 并传入参数结构体 `EventParam`。`CmpEventMgr` 立刻遍历该事件下的整条链表，把所有注册进来的函数指针挨个调一遍。



---

### 三、 底层开发必须注意的 2 个核心特性

在写 C 组件挂载事件总线时，有两个直接影响系统稳定性的细节要记牢：

1. **事件回调是“同步执行”的（在发布者的线程里跑）**
* `EventPost` 不是往消息队列里丢个包就不管了，而是**在当前调用 `EventPost` 的线程上下文里，直接逐个执行所有订阅者的回调函数**。
* **红线**：你的 `OnAppStateEvent` 回调函数必须**极短、极快、绝不阻塞**（比如只改一个标志位、发一个信号量）。如果你在事件回调里写 `Sleep(1000)` 或死等串口回复，会直接把触发该事件的 `CmpApp` 主线程卡死。


2. **不仅组件能用，你自己也可以建事件给别人订阅**
* 事件总线不是 `CmpApp` 的专利。如果你的总线驱动组件需要通知其他业务组件“某槽位电源模块掉线了”，你同样可以在自己的组件里调用 `CAL_EventCreate` 定义一个专属事件 ID，在硬件掉线瞬间调用 `CAL_EventPost` 广播出去，让其他组件自由订阅。