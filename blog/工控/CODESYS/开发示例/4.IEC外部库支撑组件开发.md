第三阶段的核心是打通“上层 IEC 61131-3（ST 语言）”与“底层 C 组件”之间的调用桥梁。

与第一阶段 C 组件之间互调用的 `DEF_ITF_API` 不同，供 IEC 外部库调用的接口必须使用 **`DEF_API`** 宏。`m4` 工具会自动把函数参数和返回值打包成一个统一内存布局的 C 结构体，供 PLC 机器码直接压栈传指针调用。

下面通过一个完整例程 **`CmpExtLibDemo`**，演示如何同时实现一个**无状态函数（`FUNCTION`）**和一个**带状态的功能块（`FUNCTION_BLOCK`）**。

---

### 一、 双端工程结构

这一阶段需要同时编写 **底层 C 组件** 和 **上位机 IEC 库工程**：

```text
Phase3_ExtLib_Demo/
├── Runtime_C/                      # 【底层】C 运行时支撑组件
│   ├── CmpExtLibDemoItf.m4         # 使用 DEF_API 声明 IEC 外部接口（自动生成传参结构体）
│   ├── CmpExtLibDemoDep.m4         # 声明实现该接口
│   └── CmpExtLibDemo.c             # 实现 CDECL_EXT 包装函数
└── CODESYS_IDE/                    # 【上层】CODESYS IDE 工程
    ├── ExtLibDemo.library          # 声明 {attribute 'external'} 空壳函数与功能块
    └── TestApp.project             # 引用该库并在 PLC_PRG 中调用测试

```

---

### 二、 第一步：编写底层 C 支撑组件

#### 1. `CmpExtLibDemoItf.m4`（定义桥接契约）

**关键规则**：CODESYS 编译器在导出外部符号时，会自动把 IEC 函数名全部转为**全小写**。因此 `DEF_API` 中的函数名必须全部小写。

```m4
SET_INTERFACE_NAME(`CmpExtLibDemo')

/**
 * 1. 对应 IEC FUNCTION: ExtCalcAdd(a : DINT; b : DINT) : DINT
 * m4 会自动生成结构体 tagextcalcadd_struct，成员依次为：a, b, 以及同名返回值 extcalcadd
 */
DEF_API(`RTS_I32', `CDECL', `extcalcadd', `(RTS_I32 a, RTS_I32 b)', 1, 0, 0x03051100)

/**
 * 2. 对应 IEC FUNCTION_BLOCK: FB_ExtAccumulator 的主执行体
 * 命名规则：<全小写功能块名>__main（注意中间是双下划线）
 */
typedef struct tagFB_ExtAccumulator
{
    RTS_IEC_BOOL bEnable;       /* VAR_INPUT  */
    RTS_IEC_DINT nStep;         /* VAR_INPUT  */
    RTS_IEC_DINT nTotal;        /* VAR_OUTPUT */
    RTS_IEC_UDINT ulCallCount;  /* VAR (内部私有状态，跨周期保留) */
} FB_ExtAccumulator;

DEF_API(`void', `CDECL', `fb_extaccumulator__main', `(FB_ExtAccumulator *pInstance)', 1, 0, 0x03051100)

```

#### 2. `CmpExtLibDemoDep.m4`

```m4
SET_COMPONENT_NAME(`CmpExtLibDemo')
COMPONENT_SOURCES(`CmpExtLibDemo.c')

COMPONENT_VERSION(`0x03051100')
COMPONENT_VENDOR(`MyVendor')
COMPONENT_ID(`0x2030')

IMPLEMENT_ITF(`CmpExtLibDemoItf.m4')

USE_ITF(`CmpLogItf.m4')
REQUIRED_IMPORTS(
    LogAdd
)

```

#### 3. `CmpExtLibDemo.c`（实现 `CDECL_EXT` 函数）

注意函数签名固定为 `void CDECL CDECL_EXT <小写函数名>(<小写函数名>_struct *p)`：

```c
#include "CmpStd.h"
#include "CmpExtLibDemoDep.h"

USE_STMT

/**
 * 1. 无状态函数实现：从 p 结构体取输入参数，把计算结果写回 p->extcalcadd
 */
void CDECL CDECL_EXT extcalcadd(extcalcadd_struct *p)
{
    if (p == NULL)
        return;

    p->extcalcadd = p->a + p->b;
}

/**
 * 2. 有状态功能块实现：通过 p->pInstance 直接读写 PLC 内存中的 FB 实例成员
 */
void CDECL CDECL_EXT fb_extaccumulator__main(fb_extaccumulator__main_struct *p)
{
    FB_ExtAccumulator *pInst;

    if (p == NULL || p->pInstance == NULL)
        return;

    pInst = p->pInstance;
    if (pInst->bEnable)
    {
        pInst->nTotal += pInst->nStep;
        pInst->ulCallCount++;
    }
}

/* --- 以下为标准组件骨架 --- */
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
    if (ulHook == CH_INIT2)
    {
        CAL_LogAdd(STD_LOGGER, COMPONENT_ID, LOG_INFO, ERR_OK, 0,
                   "[CmpExtLibDemo] External library C functions exported!");
    }
    return ERR_OK;
}

```

编译生成 `libCmpExtLibDemo.so`（或 `CmpExtLibDemo.dll`），加入 `CODESYSControl.cfg` 并重启 Runtime。

---

### 三、 第二步：在 CODESYS IDE 中制作 `.library` 外部库

1. 打开 CODESYS IDE $\rightarrow$ `File` $\rightarrow$ `New Project` $\rightarrow$ 选择 **Libraries** 分类下的 **`CODESYS Library`**，命名为 `ExtLibDemo`。
2. **添加外部函数 `ExtCalcAdd**`：
右键 `Application`（或项目树） $\rightarrow$ `Add Object` $\rightarrow$ `POU`，类型选 `Function`，返回类型 `DINT`。**务必在顶部加上 `{attribute 'external'}**`，实现体留空：
```iecst
{attribute 'external'}
FUNCTION ExtCalcAdd : DINT
VAR_INPUT
    a : DINT;
    b : DINT;
END_VAR

```


3. **添加外部功能块 `FB_ExtAccumulator**`：
新建 POU，类型选 `Function Block`，变量顺序与类型**必须与 C 结构体 `FB_ExtAccumulator` 一字不差**：
```iecst
{attribute 'external'}
FUNCTION_BLOCK FB_ExtAccumulator
VAR_INPUT
    bEnable : BOOL;
    nStep   : DINT;
END_VAR
VAR_OUTPUT
    nTotal  : DINT;
END_VAR
VAR
    ulCallCount : UDINT;
END_VAR

```


4. **编译并安装库**：
在菜单栏点击 `File` $\rightarrow$ `Save Project and Install into Library Repository`（保存并安装到库存储库）。此时 IDE 会生成编译后的 `.compiled-library` 并注册到本地库仓库中。

---

### 四、 第三步：新建测试工程验证重定位与调用

1. 新建一个标准 PLC 工程，双击 `Library Manager` $\rightarrow$ `Add Library`，搜索并添加刚才安装的 `ExtLibDemo`。
2. 在 `PLC_PRG` 中编写调用代码：
```iecst
PROGRAM PLC_PRG
VAR
    nSum     : DINT;
    fbAcc    : FB_ExtAccumulator;
    nOutVal  : DINT;
END_VAR

(* 调用底层 C 函数 *)
nSum := ExtCalcAdd(a := 100, b := 250);

(* 调用底层 C 功能块 *)
fbAcc(bEnable := TRUE, nStep := 2, nTotal => nOutVal);

```


3. **做两个对照实验（深化理解 `CmpApp` 重定位机制）**：
* **正常实验**：确保 `CmpExtLibDemo` 已在 Runtime 中加载，按 `Alt+F8` 下载并启动，观察到 `nSum` 恒为 `350`，`nOutVal` 每个周期加 `2`。
* **断链实验**：去 `CODESYSControl.cfg` 中把 `CmpExtLibDemo` 注释掉并重启 Runtime，再次在 IDE 点击下载，你会立刻在 IDE 底部消息框看到经典的 **`Unresolved reference: 'extcalcadd'`** 报错——这正是 `CmpApp` 在下载阶段向 `CmpMgr` 查询外部符号失败的直接体现。



---

### 五、 第三阶段必须死守的 3 条踩坑红线

1. **符号全小写与双下划线规则**：
* IEC 普通函数 `FooBar` $\rightarrow$ C 函数名必须是 `foobar`。
* IEC 功能块 `FB_Foo` 主体 $\rightarrow$ C 函数名必须是 `fb_foo__main`；如果功能块里还有自定义方法 `Reset()` $\rightarrow$ 对应的 C 函数名则是 `fb_foo__reset`。


2. **结构体内存对齐与类型严格对应**：
* 禁止在跨界结构体里使用 C 原生的 `int` 或 `long`（32 位和 64 位平台长度不同），必须统一使用 SDK 提供的标准跨平台定长类型：
* `BOOL` $\leftrightarrow$ `RTS_IEC_BOOL`（1 字节）
* `INT` $\leftrightarrow$ `RTS_IEC_INT`（2 字节）
* `DINT` $\leftrightarrow$ `RTS_IEC_DINT`（4 字节）
* `LREAL` $\leftrightarrow$ `RTS_IEC_LREAL`（8 字节）
* `POINTER TO ...` $\leftrightarrow$ 对应 C 指针（自动随 32/64 位架构适配 4/8 字节）


* 尽量把 4 字节/8 字节的大成员排在前面，`BOOL`/`BYTE` 排在后面，避免编译器自动填充对齐字节（Padding）导致偏移错位。


3. **C 函数在 IEC 实时任务线程中执行，严禁阻塞**：
* 当 ST 调用 `ExtCalcAdd` 时，执行代码的是高优先级的 `MainTask` 线程。如果 C 函数里调了耗时的网络收发或 `Sleep`，会直接卡死 PLC 扫描周期并触发看门狗复位。耗时的硬件操作必须遵循“ST 触发命令 $\rightarrow$ C 函数丢进后台 `SysTask` 队列并立即返回 `BUSY` $\rightarrow$ 下一周期 ST 轮询 `DONE` 状态”的异步模式。