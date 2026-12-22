第五阶段的核心是给你的 Runtime 组件装上“黑匣子”与“听诊器”——当控制器跑在现场、不能挂 GDB 断点停机时，你能直接通过 CODESYS IDE 的 **PLC Shell** 页签实时查看组件内部状态、手动触发诊断或注入故障，同时配合分级日志完成工程级排错。

下面构建一个可直接上手的组件 **`CmpDiagShellDemo`**，将 **自定义 Shell 命令（`CmpPlcShell`）**、**结构化分级日志（`CmpLog`）** 和 **运行快照诊断/故障注入** 串在一起。

---

### 一、 工程目录结构

```text
Phase5_DiagShell_Demo/
├── CmpDiagShellDemoDep.m4   # 声明依赖 CmpPlcShell、CmpLog、SysTime 等接口
└── CmpDiagShellDemo.c       # 注册 Shell 命令、解析参数、输出诊断快照与故障注入

```

---

### 二、 `CmpDiagShellDemoDep.m4`（依赖声明）

```m4
SET_COMPONENT_NAME(`CmpDiagShellDemo')
COMPONENT_SOURCES(`CmpDiagShellDemo.c')

COMPONENT_VERSION(`0x03051100')
COMPONENT_VENDOR(`MyVendor')
COMPONENT_ID(`0x2050')

USE_ITF(`CmpLogItf.m4')
USE_ITF(`CmpPlcShellItf.m4')
USE_ITF(`SysTimeItf.m4')

REQUIRED_IMPORTS(
    LogAdd,
    PlcShellRegister,
    PlcShellUnregister,
    PlcShellAppend,
    SysTimeGetMs
)

```

---

### 三、 `CmpDiagShellDemo.c`（自定义 Shell 与诊断实现）

```c
#include "CmpStd.h"
#include "CmpDiagShellDemoDep.h"
#include <stdio.h>
#include <string.h>
#include <stdlib.h>

USE_STMT

/* 组件诊断状态快照 */
typedef struct
{
    RTS_UI32 ulBootTimeMs;      /* 组件启动时间戳 (ms) */
    RTS_UI32 ulCmdCount;        /* 累计收到的 Shell 命令次数 */
    RTS_UI32 ulLastErrCode;     /* 最近一次错误码（0 表示正常） */
    RTS_UI32 ulWarnCount;       /* 累计非致命告警次数 */
    RTS_UI32 ulFatalCount;      /* 累计致命故障次数 */
    RTS_BOOL bFaultActive;      /* 当前是否处于故障状态 */
} DiagSnapshot;

static DiagSnapshot s_tDiag;

/* 统一格式化输出到 IDE 的 PLC Shell 窗口 */
static void ShellPrint(int iBlockID, const char *pszText)
{
    CAL_PlcShellAppend(pszText, iBlockID);
}

/**
 * 1. Shell 命令回调：在 IDE -> Device -> PLC Shell 中输入 mydiag 时触发
 * 支持子命令：
 *   mydiag status         查看当前组件诊断快照
 *   mydiag inject <code > 注入模拟错误码（如 1001=告警，9001=致命故障）
 *   mydiag reset          清除故障状态并复位计数器
 */
static void CDECL MyDiagShellHandler(EventParam *pEventParam)
{
    EVTPARAM_PlcShellCommand *pCmd;
    char szBuf[256];
    const char *pszArg;

    if (pEventParam == NULL || pEventParam->pParameter == NULL)
        return;

    pCmd = (EVTPARAM_PlcShellCommand *)pEventParam->pParameter;
    if (pCmd->pszCommand == NULL || strcmp(pCmd->pszCommand, "mydiag") != 0)
        return;

    s_tDiag.ulCmdCount++;
    pszArg = (pCmd->pszArguments != NULL) ? pCmd->pszArguments : "";

    /* 子命令 1：查看运行快照 */
    if (pszArg[0] == '\0' || strcmp(pszArg, "status") == 0)
    {
        RTS_UI32 ulUptimeMs = CAL_SysTimeGetMs() - s_tDiag.ulBootTimeMs;
        snprintf(szBuf, sizeof(szBuf),
                 "=== CmpDiagShellDemo Status ===\r\n"
                 "  Uptime      : %u ms\r\n"
                 "  Shell Cmds  : %u\r\n"
                 "  FaultActive : %s\r\n"
                 "  LastErrCode : 0x%04X (%u)\r\n"
                 "  Warn/Fatal  : %u / %u\r\n",
                 ulUptimeMs,
                 s_tDiag.ulCmdCount,
                 s_tDiag.bFaultActive ? "TRUE" : "FALSE",
                 s_tDiag.ulLastErrCode, s_tDiag.ulLastErrCode,
                 s_tDiag.ulWarnCount, s_tDiag.ulFatalCount);
        ShellPrint(pCmd->iBlockID, szBuf);
        return;
    }

    /* 子命令 2：故障注入（测试上层告警与日志链路） */
    if (strncmp(pszArg, "inject ", 7) == 0)
    {
        RTS_UI32 ulCode = (RTS_UI32)strtoul(pszArg + 7, NULL, 0);
        s_tDiag.ulLastErrCode = ulCode;
        s_tDiag.bFaultActive = (ulCode != 0);

        if (ulCode >= 9000)
        {
            s_tDiag.ulFatalCount++;
            CAL_LogAdd(STD_LOGGER, COMPONENT_ID, LOG_ERROR, ERR_FAILED, 0,
                       "[DiagShell] FATAL fault injected! Code=%u", ulCode);
            snprintf(szBuf, sizeof(szBuf), "Injected FATAL code: %u (logged as LOG_ERROR)\r\n", ulCode);
        }
        else if (ulCode > 0)
        {
            s_tDiag.ulWarnCount++;
            CAL_LogAdd(STD_LOGGER, COMPONENT_ID, LOG_WARNING, ERR_OK, 0,
                       "[DiagShell] Warning injected! Code=%u", ulCode);
            snprintf(szBuf, sizeof(szBuf), "Injected WARN code: %u (logged as LOG_WARNING)\r\n", ulCode);
        }
        else
        {
            snprintf(szBuf, sizeof(szBuf), "Code is 0, no fault injected.\r\n");
        }

        ShellPrint(pCmd->iBlockID, szBuf);
        return;
    }

    /* 子命令 3：复位诊断状态 */
    if (strcmp(pszArg, "reset") == 0)
    {
        s_tDiag.ulLastErrCode = 0;
        s_tDiag.ulWarnCount = 0;
        s_tDiag.ulFatalCount = 0;
        s_tDiag.bFaultActive = FALSE;

        CAL_LogAdd(STD_LOGGER, COMPONENT_ID, LOG_INFO, ERR_OK, 0,
                   "[DiagShell] Diagnostics reset via PLC Shell.");
        ShellPrint(pCmd->iBlockID, "OK: Diagnostics reset.\r\n");
        return;
    }

    /* 参数非法：给出用法提示 */
    ShellPrint(pCmd->iBlockID,
               "Usage:\r\n"
               "  mydiag status          - Show component diagnostics\r\n"
               "  mydiag inject <code>   - Inject fault (>=9000 FATAL, 1~8999 WARN)\r\n"
               "  mydiag reset           - Clear fault and counters\r\n");
}

/* --- 标准组件入口 --- */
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
    switch (ulHook)
    {
        case CH_INIT:
            memset(&s_tDiag, 0, sizeof(s_tDiag));
            s_tDiag.ulBootTimeMs = CAL_SysTimeGetMs();
            break;

        case CH_INIT2:
            /* 在 CH_INIT2 注册 Shell 命令（此时 CmpPlcShell 已在 CH_INIT 初始化完毕） */
            CAL_PlcShellRegister(
                "mydiag",
                "mydiag [status | inject <code> | reset] - Custom diagnostics",
                MyDiagShellHandler,
                0 /* 0 = C 组件回调；1 = IEC 回调 */
            );
            CAL_LogAdd(STD_LOGGER, COMPONENT_ID, LOG_INFO, ERR_OK, 0,
                       "[DiagShell] Shell command 'mydiag' registered.");
            break;

        case CH_EXIT2:
            /* 严格逆序注销 Shell 命令，防止关机期间残余请求回调到已卸载代码段 */
            CAL_PlcShellUnregister(MyDiagShellHandler);
            break;

        default:
            break;
    }
    return ERR_OK;
}

```

---

### 四、 部署与在线排错验证

1. 将编译生成的 `libCmpDiagShellDemo.so`（或 `.dll`）加入 `CODESYSControl.cfg` 的 `[ComponentManager]` 并重启 Runtime。
2. 打开 CODESYS IDE $\rightarrow$ 双击左侧 **`Device`** $\rightarrow$ 切换到 **`PLC Shell`** 页签。
3. 依次输入以下命令观察反馈：
* `?`：在系统自带命令列表里能看到你新注册的 `mydiag` 及其帮助说明。
* `mydiag status`：输出当前运行时间、命令计数、错误码和故障统计。
* `mydiag inject 1005`：切到 **`Log`** 页签能看到一条黄色 `WARNING` 日志；再输 `mydiag inject 9001`，`Log` 页签立刻多出一条红色 `ERROR` 日志。
* `mydiag reset`：一键清空错误码和故障标志。



---

### 五、 工程级排错的 3 个实战技巧

1. **Shell 回调跑在通信线程里，输出不能太长且要加锁**：
* 如果你在 Shell 命令里读取的统计结构体同时会被实时任务或后台 `SysTask` 修改，务必用 `SysSem` 加锁快照（先拷贝到局部变量再 `snprintf` 输出），避免在锁内调用 `PlcShellAppend`。
* 单次 `PlcShellAppend` 缓冲长度有限，多行列表建议分段调用，不要一次性拼一个几 KB 的大字符串。


2. **日志必须“状态边沿触发”或限流**：
* 在总线丢帧或通信超时时，绝不能每个扫描周期都调 `CAL_LogAdd(..., LOG_ERROR, ...)`，否则几秒钟就会把环形日志缓冲区冲爆，真正的根因报错反而被顶掉了。标准做法是**只在“正常 $\rightarrow$ 故障”和“故障 $\rightarrow$ 恢复”的状态跳变沿打一条日志**，过程统计交给 Shell 计数器。


3. **配合系统内置 Shell 命令联合定位**：
* `mem` / `meminfo`：排查组件是否存在内存泄漏。
* `task` / `listtasks`：查看 `SysTask` 线程和 IEC 任务的周期、最大耗时与抖动。
* `cmp`：确认你的 `.so` 组件是否真的被 `CmpMgr` 成功加载以及对应 `CmpId` 是否正确。