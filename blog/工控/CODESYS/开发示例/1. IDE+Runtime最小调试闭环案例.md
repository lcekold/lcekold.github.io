下面给出一个可直接上手的**最小组件例程（`CmpDemo`）**。它的功能非常纯粹：**被 `CmpMgr` 加载后，在生命周期的各个初始化与退出阶段通过 `CmpLog` 打印日志**，让你在 CODESYS IDE 的设备日志窗口里亲眼看到自己写的 C 代码跑起来。

---

### 一、 工程目录与文件清单

在你的 CODESYS Runtime SDK 工作目录下新建一个文件夹 `CmpDemo/`，只需准备 **3 个文件**：

```text
CmpDemo/
├── CmpDemoDep.m4    # 组件依赖声明（构建前通过 m4 工具生成 CmpDemoDep.h）
├── CmpDemo.c        # 组件核心 C 源码
└── Makefile         # Linux 编译脚本（Windows 下可直接用 SDK 自带的 VS 模板工程）

```

---

### 二、 编写组件源码

#### 1. `CmpDemoDep.m4`（声明组件身份与依赖）

这里我们只需引入 `CmpLog`（用于打印日志）和 `SysMem`（基础内存接口，几乎所有组件都会带上）。

```m4
/**
 * 组件基础信息：名称、组件ID（自定义避开官方保留段即可）、版本号
 */
SET_COMPONENT_NAME(`CmpDemo')
COMPONENT_SOURCES(`CmpDemo.c')

COMPONENT_VERSION(`0x03051100')
COMPONENT_VENDOR(`MyVendor')
COMPONENT_ID(`0x2001')

/**
 * 引入需要调用的底层系统接口定义
 */
USE_ITF(`CmpLogItf.m4')
USE_ITF(`SysMemItf.m4')

/**
 * 声明强依赖的 API（CmpMgr 启动时会自动绑定这些函数指针）
 */
REQUIRED_IMPORTS(
    LogAdd,
    LogOpen,
    LogClose
)

```

#### 2. `CmpDemo.c`（实现组件入口与生命周期钩子）

```c
#include "CmpStd.h"
#include "CmpDemoDep.h"

/* 展开 .m4 生成的全局接口指针与导入/导出语句 */
USE_STMT

static RTS_HANDLE s_hLog = RTS_INVALID_HANDLE;

/**
 * 1. 组件唯一导出入口：CmpMgr 加载动态库后第一个调用的函数
 */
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

/**
 * 2. 导出接口（本最小例程暂不向外提供 API，保留空架子即可）
 */
static int CDECL ExportFunctions(void)
{
    EXPORT_STMT;
    return ERR_OK;
}

/**
 * 3. 导入接口（从 CmpMgr 获取 LogAdd 等函数的真实内存地址）
 */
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
 * 4. 生命周期调度钩子：跟踪系统上电与退出的每一步
 */
static RTS_RESULT CDECL HookFunction(RTS_UI32 ulHook, RTS_UINTPTR ulParam1, RTS_UINTPTR ulParam2)
{
    switch (ulHook)
    {
        case CH_INIT:
        {
            /* 阶段1：基础初始化（此时 CmpLog 已就绪，可以安全打日志） */
            CAL_LogAdd(STD_LOGGER, COMPONENT_ID, LOG_INFO, ERR_OK, 0,
                       "=== [CmpDemo] CH_INIT: Component loaded! ===");
            break;
        }
        case CH_INIT2:
        {
            /* 阶段2：组件间握手与配置读取 */
            CAL_LogAdd(STD_LOGGER, COMPONENT_ID, LOG_INFO, ERR_OK, 0,
                       "=== [CmpDemo] CH_INIT2: Handshake ready! ===");
            break;
        }
        case CH_INIT3:
        {
            /* 阶段3：硬件或后台线程初始化 */
            CAL_LogAdd(STD_LOGGER, COMPONENT_ID, LOG_INFO, ERR_OK, 0,
                       "=== [CmpDemo] CH_INIT3: System startup complete! ===");
            break;
        }
        case CH_EXIT3:
        {
            /* 逆序退出阶段 */
            CAL_LogAdd(STD_LOGGER, COMPONENT_ID, LOG_INFO, ERR_OK, 0,
                       "=== [CmpDemo] CH_EXIT3: Component shutting down... ===");
            break;
        }
        default:
            break;
    }
    return ERR_OK;
}

```

---

### 三、 编译生成动态库

编译分两步：**先用 `m4` 预处理生成 `CmpDemoDep.h**`，**再用 C 编译器编出动态库**。

#### 方式 A：Linux 控制器 / 虚拟机下编译（生成 `libCmpDemo.so`）

假设你的 SDK 路径在 `/opt/codesys_sdk`（请替换为实际路径）：

```makefile
SDK_DIR = /opt/codesys_sdk
INC_DIR = $(SDK_DIR)/Components
M4_DIR  = $(SDK_DIR)/BuildUtils/M4

TARGET  = libCmpDemo.so

all: $(TARGET)

# 第一步：用 m4 工具将 CmpDemoDep.m4 展开为 CmpDemoDep.h
CmpDemoDep.h: CmpDemoDep.m4
	m4 -I $(M4_DIR) -I $(INC_DIR) $(M4_DIR)/Implementation.m4 CmpDemoDep.m4 > CmpDemoDep.h

# 第二步：编译动态库（Linux 下宏定义为 LINUX）
$(TARGET): CmpDemoDep.h CmpDemo.c
	gcc -shared -fPIC -O2 -DLINUX -I. -I$(INC_DIR) CmpDemo.c -o $(TARGET)

clean:
	rm -f CmpDemoDep.h $(TARGET)

```

执行 `make` 后，当前目录会生成 **`libCmpDemo.so`**。

#### 方式 B：Windows 软 PLC 下编译（生成 `CmpDemo.dll`）

1. 直接复制 SDK 中自带的 `Templates/CmpTemplate` 文件夹，重命名为 `CmpDemo`。
2. 用里面提供的文件替换 `CmpDemoDep.m4` 和 `CmpDemo.c`。
3. 用 Visual Studio 打开工程，确认预处理器宏包含 `WIN32` / `_WINDOWS`，点击生成即可得到 **`CmpDemo.dll`**（注意位数需与软 PLC 一致，64 位 `Control Win V3 x64` 必须编 64 位 DLL）。

---

### 四、 部署并修改 `CODESYSControl.cfg`

1. **拷贝库文件**：
* **Linux**：将 `libCmpDemo.so` 拷贝到 Runtime 运行目录（通常是 `/opt/codesys/bin/` 或 `/usr/lib/`）。
* **Windows**：将 `CmpDemo.dll` 拷贝到 `C:\Program Files\CODESYS 3.5.x.x\GatewayPLC\`（即 `CODESYSControl.exe` 所在目录）。


2. **修改配置文件 `CODESYSControl.cfg**`：
打开 Runtime 同级目录下的 `CODESYSControl.cfg`，找到 `[ComponentManager]` 段落，在列表末尾追加一行（序号紧接上一行递增，注意**不要写 `lib` 前缀和 `.so`/`.dll` 后缀**）：

```ini
[ComponentManager]
Component.0=CmpBlkDrvTcp
Component.1=CmpBlkDrvUdp
; ... 原有组件保持不动 ...
Component.12=CmpDemo

```

3. **重启 Runtime**：
* **Linux**：执行 `systemctl restart codesyscontrol` 或手动重启 `./codesyscontrol`。
* **Windows**：右键电脑右下角任务栏的 **CODESYS Control Win** 托盘图标 $\rightarrow$ `Stop PLC` $\rightarrow$ `Start PLC`。



---

### 五、 在 CODESYS IDE 中验证闭环

1. **新建工程并连接设备**：
* 打开 CODESYS IDE $\rightarrow$ `File` $\rightarrow$ `New Project` $\rightarrow$ `Standard project`。
* 设备选择你的控制器类型（如 `CODESYS Control Win V3 x64` 或 `CODESYS Control for Linux SL`），语言选 `ST`。
* 双击左侧设备树的 **`Device`** $\rightarrow$ 在 `Communication Settings` 页签点击 **`Scan Network`**，选中你的控制器并连接。


2. **查看组件运行日志（关键验证点）**：
* 切换到 `Device` 页面的 **`Log`（日志）** 标签页，点击右上角绿色刷新按钮。
* 你会看到组件列表里出现了 **`CmpDemo`**（对应 ID `0x2001`），并且打印出三行启动记录：
```text
=== [CmpDemo] CH_INIT: Component loaded! ===
=== [CmpDemo] CH_INIT2: Handshake ready! ===
=== [CmpDemo] CH_INIT3: System startup complete! ===

```




3. **跑通一个最小 ST 程序**：
* 双击左侧 `PLC_PRG (PRG)`，输入两行测试代码：
```iecst
PROGRAM PLC_PRG
VAR
    nCounter : DINT := 0;
END_VAR

nCounter := nCounter + 1;

```


* 按 `Alt + F8`（Login 下载） $\rightarrow$ 按 `F5`（Start 启动），看到 `nCounter` 开始高速自增，至此你已经彻底跑通了“C 组件编译加载 + Runtime 日志观测 + IDE 在线下载运行”的完整闭环。



---

### 常见排错提示

* **重启 Runtime 后没看到日志，或者 Runtime 闪退**：检查 `CmpDemo.dll` / `libCmpDemo.so` 的**架构位数**（x86 / x64 / ARM）是否与 Runtime 可执行文件一致；Linux 下可用 `ldd libCmpDemo.so` 检查是否有未找到的依赖库。
* **IDE 日志里报错 `Component CmpDemo not found**`：检查 `CODESYSControl.cfg` 中的组件名是否拼写一致，以及库文件是否放在 Runtime 搜索路径（`LD_LIBRARY_PATH` 或可执行文件同级目录）下。