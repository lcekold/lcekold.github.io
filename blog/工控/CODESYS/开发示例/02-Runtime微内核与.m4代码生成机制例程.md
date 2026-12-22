为了吃透 Runtime 微内核和 `.m4` 代码生成机制，这一阶段的例程不再只写单个孤立组件，而是构建**一对相互协作的组件**：

* **提供方组件 `CmpMathProvider**`：通过 **`Itf.m4`** 对外暴露一个纯 C 接口 `MathProviderAdd()`，并在内部完整追踪从上电初始化到关机退出的全生命周期钩子。
* **调用方组件 `CmpMathConsumer**`：在 **`Dep.m4`** 中引用对方的接口文件，通过 `CAL_MathProviderAdd()` 跨组件调用该接口。

通过这个例程，你可以亲眼看到 `.m4` 工具是如何自动生成 `.h` 头文件、导出表和函数指针的。

---

### 一、 工程目录结构

在 SDK 工作目录下新建以下文件：

```text
Phase1_M4_Demo/
├── CmpMathProvider/
│   ├── CmpMathProviderItf.m4   # 【核心】对外接口声明（生成 CmpMathProviderItf.h）
│   ├── CmpMathProviderDep.m4   # 组件依赖与接口实现声明（生成 CmpMathProviderDep.h）
│   └── CmpMathProvider.c       # 提供方 C 源码（实现接口 + 全生命周期日志）
├── CmpMathConsumer/
│   ├── CmpMathConsumerDep.m4   # 引用 Provider 的接口并声明导入
│   └── CmpMathConsumer.c       # 调用方 C 源码（使用 CAL_MathProviderAdd）
└── Makefile                    # 演示 m4 预处理与双动态库编译

```

---

### 二、 编写提供方组件（`CmpMathProvider`）

#### 1. `CmpMathProviderItf.m4`（定义对外公开的 C 接口）

这是第一阶段最核心的文件。只要写好它，`m4` 预处理工具就会自动为所有调用方生成 `CAL_MathProviderAdd` 宏，同时为提供方生成 `EXPORT_STMT` 注册代码。

```m4
/**
 * 声明接口名称（必须与文件名 CmpMathProviderItf.m4 的前缀一致）
 */
SET_INTERFACE_NAME(`CmpMathProvider')

/**
 * 定义纯 C 组件间接口：DEF_ITF_API(返回值类型, 调用约定, 函数名, 参数列表)
 * 注：DEF_ITF_API 用于 C 组件之间互相调用；如果是给 IEC/ST 调用的外部库则用 DEF_API
 */
DEF_ITF_API(`RTS_RESULT', `CDECL', `MathProviderAdd', `(RTS_I32 a, RTS_I32 b, RTS_I32 *pResult)')

```

#### 2. `CmpMathProviderDep.m4`（声明本组件实现该接口）

```m4
SET_COMPONENT_NAME(`CmpMathProvider')
COMPONENT_SOURCES(`CmpMathProvider.c')

COMPONENT_VERSION(`0x03051100')
COMPONENT_VENDOR(`MyVendor')
COMPONENT_ID(`0x2010')

/* 声明本组件“实现” CmpMathProviderItf.m4 中定义的接口（自动生成 EXPORT_STMT） */
IMPLEMENT_ITF(`CmpMathProviderItf.m4')

/* 依赖系统日志接口 */
USE_ITF(`CmpLogItf.m4')
REQUIRED_IMPORTS(
    LogAdd
)

```

#### 3. `CmpMathProvider.c`（实现接口函数 + 追踪完整生命周期）

```c
#include "CmpStd.h"
#include "CmpMathProviderDep.h"

USE_STMT

static RTS_UI32 s_ulCycleCount = 0;

/* 实现对外暴露的 C 接口函数 */
RTS_RESULT CDECL MathProviderAdd(RTS_I32 a, RTS_I32 b, RTS_I32 *pResult)
{
    if (pResult == NULL)
        return ERR_PARAMETER;

    *pResult = a + b;
    return ERR_OK;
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
    /* 自动把 MathProviderAdd 的函数地址注册进 CmpMgr 全局哈希表 */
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
 * 完整追踪微内核生命周期的各个状态机阶段
 */
static RTS_RESULT CDECL HookFunction(RTS_UI32 ulHook, RTS_UINTPTR ulParam1, RTS_UINTPTR ulParam2)
{
    switch (ulHook)
    {
        case CH_INIT:
            /* 阶段1：自身静态数据结构初始化（此时其他组件可能尚未完成 Export/Import） */
            CAL_LogAdd(STD_LOGGER, COMPONENT_ID, LOG_INFO, ERR_OK, 0, "[Provider] 1. CH_INIT");
            break;

        case CH_INIT2:
            /* 阶段2：所有组件的 ExportFunctions 和 ImportFunctions 均已完成，可安全跨组件调用 */
            CAL_LogAdd(STD_LOGGER, COMPONENT_ID, LOG_INFO, ERR_OK, 0, "[Provider] 2. CH_INIT2");
            break;

        case CH_INIT3:
            /* 阶段3：系统级启动收尾（适合在此拉起 SysTask 后台线程） */
            CAL_LogAdd(STD_LOGGER, COMPONENT_ID, LOG_INFO, ERR_OK, 0, "[Provider] 3. CH_INIT3");
            break;

        case CH_COMM_CYCLE:
            /* 运行期：主循环周期调度钩子（注意：此函数在主循环中运行，严禁阻塞！） */
            if (s_ulCycleCount == 0)
            {
                CAL_LogAdd(STD_LOGGER, COMPONENT_ID, LOG_INFO, ERR_OK, 0,
                           "[Provider] 4. CH_COMM_CYCLE entered (first tick)");
            }
            s_ulCycleCount++;
            break;

        case CH_EXIT3:
            /* 关机阶段1（逆序）：停止后台线程、注销事件订阅 */
            CAL_LogAdd(STD_LOGGER, COMPONENT_ID, LOG_INFO, ERR_OK, 0, "[Provider] 5. CH_EXIT3");
            break;

        case CH_EXIT2:
            /* 关机阶段2（逆序）：释放与其他组件交互的资源 */
            CAL_LogAdd(STD_LOGGER, COMPONENT_ID, LOG_INFO, ERR_OK, 0, "[Provider] 6. CH_EXIT2");
            break;

        case CH_EXIT:
            /* 关机阶段3（逆序）：释放自身静态内存，随后动态库被卸载 */
            CAL_LogAdd(STD_LOGGER, COMPONENT_ID, LOG_INFO, ERR_OK, 0, "[Provider] 7. CH_EXIT");
            break;

        default:
            break;
    }
    return ERR_OK;
}

```

---

### 三、 编写调用方组件（`CmpMathConsumer`）

#### 1. `CmpMathConsumerDep.m4`（导入自定义接口）

```m4
SET_COMPONENT_NAME(`CmpMathConsumer')
COMPONENT_SOURCES(`CmpMathConsumer.c')

COMPONENT_VERSION(`0x03051100')
COMPONENT_VENDOR(`MyVendor')
COMPONENT_ID(`0x2011')

/* 引入系统日志接口 + 刚刚自己编写的 Provider 接口 */
USE_ITF(`CmpLogItf.m4')
USE_ITF(`CmpMathProviderItf.m4')

/* 声明强依赖：CmpMgr 会在 ImportFunctions 阶段查找 MathProviderAdd 的地址 */
REQUIRED_IMPORTS(
    LogAdd,
    MathProviderAdd
)

```

#### 2. `CmpMathConsumer.c`（调用跨组件 C 接口）

```c
#include "CmpStd.h"
#include "CmpMathConsumerDep.h"

USE_STMT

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

static RTS_RESULT CDECL HookFunction(RTS_UI32 ulHook, RTS_UINTPTR ulParam1, RTS_UINTPTR ulParam2)
{
    if (ulHook == CH_INIT3)
    {
        RTS_I32 nSum = 0;
        /* 直接使用 .m4 自动生成的 CAL_ 宏调用 Provider 组件的函数 */
        RTS_RESULT res = CAL_MathProviderAdd(125, 375, &nSum);

        CAL_LogAdd(STD_LOGGER, COMPONENT_ID, LOG_INFO, res, 0,
                   "[Consumer] Called CAL_MathProviderAdd(125, 375) -> Result = %d", nSum);
    }
    return ERR_OK;
}

```

---

### 四、 编译并观察 `.m4` 生成的中间头文件（关键学习动作）

使用下面的 `Makefile` 执行编译。**编译完成后，不要急着部署，先打开生成的 3 个 `.h` 文件看一看**：

```makefile
SDK_DIR = /opt/codesys_sdk
INC_DIR = $(SDK_DIR)/Components
M4_DIR  = $(SDK_DIR)/BuildUtils/M4

PROV_DIR = CmpMathProvider
CONS_DIR = CmpMathConsumer

all: libCmpMathProvider.so libCmpMathConsumer.so

# 1. 由 Itf.m4 生成公共接口头文件（使用 Interface.m4 模板）
$(PROV_DIR)/CmpMathProviderItf.h: $(PROV_DIR)/CmpMathProviderItf.m4
	m4 -I $(M4_DIR) -I $(INC_DIR) $(M4_DIR)/Interface.m4 $< > $@

# 2. 生成 Provider 的 Dep.h（使用 Implementation.m4 模板）
$(PROV_DIR)/CmpMathProviderDep.h: $(PROV_DIR)/CmpMathProviderDep.m4 $(PROV_DIR)/CmpMathProviderItf.h
	m4 -I $(M4_DIR) -I $(INC_DIR) -I $(PROV_DIR) $(M4_DIR)/Implementation.m4 $< > $@

# 3. 生成 Consumer 的 Dep.h（同样需要 -I $(PROV_DIR) 以找到 CmpMathProviderItf.m4）
$(CONS_DIR)/CmpMathConsumerDep.h: $(CONS_DIR)/CmpMathConsumerDep.m4 $(PROV_DIR)/CmpMathProviderItf.h
	m4 -I $(M4_DIR) -I $(INC_DIR) -I $(PROV_DIR) $(M4_DIR)/Implementation.m4 $< > $@

libCmpMathProvider.so: $(PROV_DIR)/CmpMathProviderDep.h $(PROV_DIR)/CmpMathProvider.c
	gcc -shared -fPIC -O2 -DLINUX -I$(PROV_DIR) -I$(INC_DIR) $(PROV_DIR)/CmpMathProvider.c -o $@

libCmpMathConsumer.so: $(CONS_DIR)/CmpMathConsumerDep.h $(CONS_DIR)/CmpMathConsumer.c
	gcc -shared -fPIC -O2 -DLINUX -I$(CONS_DIR) -I$(PROV_DIR) -I$(INC_DIR) $(CONS_DIR)/CmpMathConsumer.c -o $@

clean:
	rm -f $(PROV_DIR)/*.h $(CONS_DIR)/*.h *.so

```

#### 打开生成的 `.h` 文件重点查看这 3 处展开结果：

1. **打开 `CmpMathProviderItf.h**`：
* 你会看到自动生成的函数原型 `RTS_RESULT CDECL MathProviderAdd(...)`、函数指针类型 `PFMATHPROVIDERADD`，以及给调用方使用的宏 `#define CAL_MathProviderAdd  pfMathProviderAdd`。


2. **打开 `CmpMathProviderDep.h**`：
* 搜索 `EXPORT_STMT`，你会看到 `m4` 自动把 `MathProviderAdd` 填进了 `s_pfCMRegisterAPI` 调用语句中。


3. **打开 `CmpMathConsumerDep.h**`：
* 搜索 `IMPORT_STMT`，你会看到 `m4` 自动生成了 `static PFMATHPROVIDERADD pfMathProviderAdd = NULL;` 以及对应的 `s_pfCMGetAPI2("MathProviderAdd", ...)` 查找代码。



---

### 五、 验证微内核的“加载顺序无关性”实验

将两个 `.so`（或 `.dll`）部署到 Runtime 目录，在 `CODESYSControl.cfg` 中刻意把 **Consumer 写在 Provider 前面**：

```ini
[ComponentManager]
; ... 原有组件 ...
Component.12=CmpMathConsumer
Component.13=CmpMathProvider

```

重启 Runtime 后，在 CODESYS IDE 的 **Device $\rightarrow$ Log** 窗口观察结果，你可以验证两个核心微内核特性：

1. **跨组件调用成功**：尽管 `Consumer` 排在前面加载，但因为微内核采用**两阶段全局绑定**（先对所有组件统一调用 `ExportFunctions` 建好总表，再统一调用 `ImportFunctions` 查表），`Consumer` 依然能准确拿到 `Provider` 的函数指针并打印出：
```text
[Consumer] Called CAL_MathProviderAdd(125, 375) -> Result = 500

```


2. **生命周期严格有序**：停止或重启 Runtime 时，日志中 `CH_INIT` $\rightarrow$ `CH_INIT2` $\rightarrow$ `CH_INIT3` 严格按配置文件从上到下正序触发，而关机时的 `CH_EXIT3` $\rightarrow$ `CH_EXIT2` $\rightarrow$ `CH_EXIT` 则是严格从下到上**逆序**触发。


# 问：itf文件用于定义对外公开的C接口，而Dep文件用于声明本组件应该实现哪些接口以及依赖于哪些接口，我理解的对么

**完全正确，你的理解精准抓住了 `.itf` 和 `.dep` 的核心分工。**

把这两个文件类比成标准 C 工程里的概念，它们的职责边界非常纯粹：

---

### 1. `*Itf.m4`（接口契约文件 —— 相当于“公共契约头文件”）

它只关心“接口长什么样”，完全不关心谁来实现、也不关心谁来调用。

* **里面放什么**：
* `SET_INTERFACE_NAME`：接口唯一标识名。
* 公共数据结构、枚举、错误码和常量宏。
* 接口函数声明：`DEF_ITF_API`（供其他 C 组件调用）或 `DEF_API`（供上层 IEC/ST 外部库调用）。


* **`m4` 展开后变成什么（`*Itf.h`）**：
* 生成标准的 C 函数原型、函数指针类型定义（如 `PFMATHPROVIDERADD`）以及给调用方使用的 `CAL_xxx` 宏。任何组件只要想调这个接口，引入这份头文件即可。



---

### 2. `*Dep.m4`（组件装配清单 —— 相当于“组件的接线表”）

它归属于某一个具体的组件，专门向 `CmpMgr` 汇报“我是谁、我提供什么、我需要什么”。

* **里面放什么**：
1. **组件身份信息**：`SET_COMPONENT_NAME`、`COMPONENT_ID`、`COMPONENT_VERSION`、`COMPONENT_SOURCES`。
2. **我实现哪些接口（`IMPLEMENT_ITF`）**：声明本组件兑现了哪个 `*Itf.m4` 的契约。`m4` 工具据此自动生成 `EXPORT_STMT`，在开机时把本组件的函数地址登记到 `CmpMgr` 全局路由表。
3. **我依赖哪些接口（`USE_ITF` + `REQUIRED_IMPORTS` / `OPTIONAL_IMPORTS`）**：声明本组件要调用哪些外部接口。`m4` 工具据此在组件内部自动生成静态函数指针（如 `static PFLOGADD pfLogAdd;`）和 `IMPORT_STMT` 查表代码。


* **`m4` 展开后变成什么（`*Dep.h`）**：
* 生成 `USE_STMT`、`EXPORT_STMT`、`IMPORT_STMT` 这三个核心宏的具体展开代码，直接服务于你写的那份 `.c` 源文件。



---

### 两个实战中的重要补充细节

1. **不是每个组件都需要写自己的 `*Itf.m4**`
* **公共服务组件 / IEC 外部库支撑组件**：因为要对外暴露新函数给别人调，所以**既有 `Itf.m4` 也有 `Dep.m4**`。
* **标准设备驱动组件（`IoDrv`）或纯业务执行组件**：它实现的是 CODESYS 官方已经定义好的标准接口（`CmpIoDrvItf.m4`），不向外暴露私有 C 函数，所以工程里**只有 `Dep.m4`，不需要写 `Itf.m4**`（只需在 `Dep.m4` 里写 `IMPLEMENT_ITF(\`CmpIoDrvItf.m4')` 即可）。


2. **依赖导入区分“强依赖”与“弱依赖”**
在 `*Dep.m4` 中声明依赖函数时，有两种写法，直接决定组件兼容性：
* **`REQUIRED_IMPORTS(...)`（强依赖）**：开机时如果 `CmpMgr` 路由表里找不到其中任何一个函数，当前组件会**直接加载失败并退出**（适合 `LogAdd`、`SysMemAllocData` 等核心基础函数）。
* **`OPTIONAL_IMPORTS(...)`（弱依赖）**：如果目标组件没加载，当前组件**依然可以正常启动**，只是对应的函数指针保持为 `NULL`。代码里在调用前做一次判空（`if (CHK_XxxFunction)`）即可实现功能降级，这在需要兼容不同配置裁剪的控制器固件时非常有用。

# 问： runtime微内核是什么意思，如何理解？

**“Runtime 微内核”**指的是 CODESYS 运行时最底层的核心引擎（以 `CmpMgr` 为主体）本身**不包含任何具体的 PLC 执行、总线通信或硬件控制逻辑**，它只提供最精简的“组件加载、接口路由、生命周期调度和对象管理”四大基础机制，而把几乎所有实际功能都拆成独立插件（Component）挂载在它周围。

这和操作系统领域里“宏内核（如传统 Linux）”与“微内核（如 QNX）”的设计思想完全一致。可以从以下三个维度来理解它：

---

### 1. 对比传统嵌入式“大杂烩”架构（为什么叫“微”）

在传统的单片机或工控机程序里，开发者往往把所有功能写在一个工程里静态编译：

* **传统单体架构（宏内核思维）**：`main()` 函数直接 `#include` 串口驱动、网口协议栈、Flash 存储、逻辑解释器，所有模块在编译期就死死焊在一起。想删掉以太网功能，或者加一个新总线，就得改核心源码重新全量编译。
* **CODESYS 微内核架构**：可执行主程序（如 `codesyscontrol`）启动后，本质上是一个“空壳调度器”。它不知道什么是梯形图，不知道什么是 EtherCAT，甚至不知道怎么申请内存或打印日志。它唯一认识的只有一份组件清单（`CODESYSControl.cfg` 或静态组件数组）。

---

### 2. 微内核里“有什么”与“没有什么”

把边界画清楚，就能一眼看透它的极简设计：

| 划分边界 | 具体包含的内容 | 角色定位 |
| --- | --- | --- |
| **微内核内部**<br>

<br>（极简底座，仅 `CmpMgr`） | 1. **组件加载器**：读取配置加载 `.so`/`.dll` 或静态数组<br>

<br>2. **全局 API 路由表**：管理所有函数名与内存地址的映射<br>

<br>3. **生命周期状态机**：按序广播 `CH_INIT` $\rightarrow$ `CH_COMM_CYCLE` $\rightarrow$ `CH_EXIT`<br>

<br>4. **类与对象工厂**：管理 `IBase` 多实例创建与销毁 | **只搭舞台、不管演戏**<br>

<br>（纯机制，零业务） |
| **微内核外部**<br>

<br>（全都是平等的插件组件） | • **OS 抽象插件**：`SysMem`（内存）、`SysTask`（线程）、`SysSocket`（网络）<br>

<br>• **PLC 核心插件**：`CmpApp`（跑 ST 代码）、`CmpSchedule`（任务调度）、`CmpIoMgr`（I/O 映像）<br>

<br>• **第三方厂商插件**：`IoDrv`（自定义总线驱动）、IEC 外部库支撑组件 | **上台演戏的演员**<br>

<br>（在微内核看来全都是平级组件） |

最能体现“微内核”彻底性的一点是：**就连 `CmpApp`（运行 PLC 程序的引擎）和 `CmpIoMgr`（I/O 管理器），在 `CmpMgr` 眼里也只是两个普通组件**，地位和你自己写的 `CmpDemo` 完全一样，都是通过同一套 `ComponentEntry` 和 API 路由表接入系统的。

---

### 3. 工业控制器为什么要设计成微内核？

工业自动化硬件的跨度极大，从几十块钱的 Cortex-M 单片机到几万块钱的多核工控机都要跑 CODESYS，微内核解决了三个致命工程难题：

1. **一套底座通吃全平台（可裁剪性）**：
* 在资源受限的 MCU 上，把 `CmpMgr` 和十几个必要的静态组件编译进一个 `.bin` 固件，几十 KB 内存就能跑起来；
* 在 Linux 工控机上，同一个 `CmpMgr` 底座可以通过配置文件动态挂载上百个 `.so` 组件（加上 WebVisu 网页可视化、OPC UA 服务器、SoftMotion 运动控制等）。


2. **商业隔离与二次开发（零耦合扩展）**：
* 德国 CODESYS 官方只需交付编译好的微内核与标准组件二进制包，无需公开核心源码；
* 控制器厂商（如信捷、汇川等）只需要按标准契约编写自己的 `IoDrv` 或外部库 `.so` 组件，填进 `.cfg` 配置文件，就能把自家专有总线和电源模块无缝接入整套生态。


3. **启动与退出的确定性**：
* 当系统里有五六十个组件互相调用时，手动管理初始化顺序极易产生死锁或空指针崩溃。微内核通过统一的“先全部 `Export` 建表 $\rightarrow$ 再全部 `Import` 绑定 $\rightarrow$ 再分阶段 `INIT` $\rightarrow$ 关机逆序 `EXIT`”机制，从架构上消除了组件间的启动依赖混乱。



你可以把 Runtime 微内核想象成一块“只带电源和标准 PCIe 插槽的主板”：主板本身不负责算图形也不负责连网，但它定死了统一的插槽规范和供电时序；显卡、网卡、声卡（各个组件）只要按规范插上去，就能自动通电、互相找到对方并协同工作。