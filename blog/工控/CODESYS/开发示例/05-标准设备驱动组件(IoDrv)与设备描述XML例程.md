第四阶段的核心是让上位机设备描述文件（`.devdesc.xml`）**与**底层 C 驱动组件（`ICmpIoDrv`）**通过**“连接器类型（`moduleType`）+ 参数编号（`ParameterId`）”严丝合缝地对接起来。

为了让你在没有任何外部硬件的情况下（仅用本机软 PLC 或 Linux 板子）就能直接跑通全流程，下面设计一个**带内部闭环回环（Loopback）的虚拟从站驱动例程 `IoDrvSimpleBus**`：

* **配置参数（`ParameterId = 3001`）**：增益系数 `GainFactor`（用户在 IDE 设备参数页里设置）。
* **输出通道（`ParameterId = 2000`，`%QW`）**：PLC 发给驱动的控制指令 `CmdValue`。
* **输入通道（`ParameterId = 1000`，`%IW`）**：驱动返回给 PLC 的反馈值 `FbValue`（驱动内部模拟硬件计算：`FbValue = CmdValue * GainFactor`）。

---

### 一、 工程文件清单

```text
Phase4_IoDrv_Demo/
├── DeviceDescription/
│   └── SimpleBusDevice.devdesc.xml   # 【上位机】设备描述 XML（导入 CODESYS 设备存储库）
└── Runtime_C/
    ├── IoDrvSimpleBusDep.m4          # 【底层】声明实现 ICmpIoDrv 标准接口与类工厂
    └── IoDrvSimpleBus.c              # 【底层】实现 IBase/ICmpIoDrv 对象及配置/映射/读写回调

```

---

### 二、 第一步：编写设备描述文件（`SimpleBusDevice.devdesc.xml`）

新建文本文件并保存为 `SimpleBusDevice.devdesc.xml`（注意 UTF-8 编码）。重点关注 XML 里的 ID 是如何与后面 C 代码里的宏一一对应的：

```xml
<?xml version="1.0" encoding="utf-8"?>
<DeviceDescription xmlns="http://www.3s-software.com/schemas/DeviceDescription-1.0.xsd"
                   xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <Types namespace="local">
    <EnumType basetype="std:DINT" name="EnumGain">
      <Enum identifier="x1"><Value>1</Value><VisibleName name="local:gain1">1 倍增益</VisibleName></Enum>
      <Enum identifier="x10"><Value>10</Value><VisibleName name="local:gain10">10 倍增益</VisibleName></Enum>
    </EnumType>
  </Types>

  <Strings namespace="local">
    <Language lang="zh-CHS">
      <String identifier="devName">SimpleBus 虚拟模拟量模块</String>
      <String identifier="devDesc">Phase 4 IoDrv 驱动开发教学例程设备</String>
      <String identifier="gainName">反馈增益系数 (GainFactor)</String>
      <String identifier="inName">反馈输入值 (FbValue)</String>
      <String identifier="outName">控制输出值 (CmdValue)</String>
      <String identifier="gain1">1 倍 (x1)</String>
      <String identifier="gain10">10 倍 (x10)</String>
    </Language>
  </Strings>

  <Device hideInCatalogue="false">
    <!-- 1. 设备唯一三元组标识 (Type=40100 表示自定义总线/IO设备) -->
    <DeviceIdentification>
      <Type>40100</Type>
      <Id>1001 0001</Id>
      <Version>1.0.0.0</Version>
    </DeviceIdentification>

    <DeviceInfo>
      <Name name="local:devName">SimpleBus 虚拟模拟量模块</Name>
      <Description name="local:devDesc">Phase 4 IoDrv 驱动开发教学例程设备</Description>
      <Vendor>MyVendor</Vendor>
      <OrderNumber>SB-IO-01</OrderNumber>
    </DeviceInfo>

    <!-- 2. 连接器定义：moduleType="40100" 必须与 C 代码中的 MY_MODULE_TYPE 一致 -->
    <Connector moduleType="40100" interface="MyVendor.SimpleBus" role="child" explicit="false" connectorId="1">
      <InterfaceName name="local:devName">SimpleBus 接口</InterfaceName>

      <HostParameterSet>
        <!-- 配置参数 ParameterId="3001"：不会进入 %I/%Q 映射，仅在下载配置时读取 -->
        <Parameter ParameterId="3001" type="local:EnumGain">
          <Attributes channel="none" download="true" functional="false" onlineaccess="readwrite" />
          <Default>10</Default>
          <Name name="local:gainName">反馈增益系数 (GainFactor)</Name>
        </Parameter>

        <!-- 输入通道 ParameterId="1000"：映射到 PLC 输入映像区 (%IW) -->
        <Parameter ParameterId="1000" type="std:INT">
          <Attributes channel="input" download="true" functional="false" onlineaccess="read" />
          <Default>0</Default>
          <Name name="local:inName">反馈输入值 (FbValue)</Name>
        </Parameter>

        <!-- 输出通道 ParameterId="2000"：映射到 PLC 输出映像区 (%QW) -->
        <Parameter ParameterId="2000" type="std:INT">
          <Attributes channel="output" download="true" functional="false" onlineaccess="readwrite" />
          <Default>0</Default>
          <Name name="local:outName">控制输出值 (CmdValue)</Name>
        </Parameter>
      </HostParameterSet>
    </Connector>
  </Device>
</DeviceDescription>

```

---

### 三、 第二步：编写底层 C 驱动组件（`IoDrvSimpleBus`）

#### 1. `IoDrvSimpleBusDep.m4`

注意这里不再写 `Itf.m4`，而是用 `IMPLEMENT_ITF(\`CmpIoDrvItf.m4')`声明本组件实现官方的`ICmpIoDrv` 标准驱动接口：

```m4
SET_COMPONENT_NAME(`IoDrvSimpleBus')
COMPONENT_SOURCES(`IoDrvSimpleBus.c')

COMPONENT_VERSION(`0x03051100')
COMPONENT_VENDOR(`MyVendor')
COMPONENT_ID(`0x2040')

/* 声明实现标准 I/O 驱动接口 */
IMPLEMENT_ITF(`CmpIoDrvItf.m4')

/* 导入 CmpIoMgr、CmpLog、SysMem 接口 */
USE_ITF(`CmpIoMgrItf.m4')
USE_ITF(`CmpLogItf.m4')
USE_ITF(`SysMemItf.m4')

REQUIRED_IMPORTS(
    LogAdd,
    SysMemAllocData,
    SysMemFreeData,
    IoMgrRegisterInstance,
    IoMgrUnregisterInstance,
    IoMgrConfigGetFirstConnector,
    IoMgrConfigGetNextConnector,
    IoMgrConfigGetParameter,
    IoMgrConfigSetDriver,
    IoMgrCopyInputLE,
    IoMgrCopyOutputLE
)

```

#### 2. `IoDrvSimpleBus.c`（纯 C 实现 `IBase` + `ICmpIoDrv` 对象接口）

在 CODESYS 的纯 C 面向对象模型中，驱动实例结构体需要包含 `IBase` 和 `ICmpIoDrv` 两个虚函数表结构体，供 `CmpIoMgr` 通过 `QueryInterface` 获取驱动接口：

```c
#include "CmpStd.h"
#include "IoDrvSimpleBusDep.h"

USE_STMT

/* 与 SimpleBusDevice.devdesc.xml 严格对应的常量定义 */
#define CLASSID_CIoDrvSimpleBus   ADDVENDORID(CMP_VENDORID, 0x2040)
#define MY_MODULE_TYPE            40100
#define PARAM_ID_GAIN             3001
#define PARAM_ID_INPUT_FB         1000
#define PARAM_ID_OUTPUT_CMD       2000

/* 驱动实例对象结构体（模拟 C++ 多继承：IBase + ICmpIoDrv） */
typedef struct
{
    IBase_C      Base;              /* 基础对象接口 */
    ICmpIoDrv_C  IoDrv;             /* 标准 I/O 驱动接口 */
    IBase       *pIBase;            /* 指向自身的 IBase 指针 */
    ICmpIoDrv   *pIoDrv;            /* 指向自身的 ICmpIoDrv 指针 */

    /* 业务数据区 */
    IoConfigConnector *pConnector;  /* 认领到的设备树连接器节点 */
    RTS_I16      nGainFactor;       /* 从 XML ParameterId=3001 读取的增益 */
    RTS_I16      nInFeedback;       /* 本地输入镜像 -> 刷入 %IW */
    RTS_I16      nOutCommand;       /* 本地输出镜像 <- 取自 %QW */
} IoDrvSimpleBus;

static IBase      *s_pIBase = NULL;
static RTS_HANDLE  s_hIoDrv = RTS_INVALID_HANDLE;

/* 前置声明 */
static IBase* CDECL CreateInstance(CLASSID cid, RTS_RESULT *pResult);
static RTS_RESULT CDECL DeleteInstance(IBase *pIBase);

/* =========================================================================
 * 1. IBase 基础接口实现（AddRef / Release / QueryInterface）
 * ========================================================================= */
static RTS_UI32 CDECL Base_AddRef(IBase *pIBase)
{
    return 1;
}

static RTS_UI32 CDECL Base_Release(IBase *pIBase)
{
    return 1;
}

static void* CDECL Base_QueryInterface(IBase *pIBase, ITFID iid, RTS_RESULT *pResult)
{
    IoDrvSimpleBus *pObj = (IoDrvSimpleBus *)pIBase;
    if (pObj == NULL)
    {
        RTS_SETRESULT(pResult, ERR_PARAMETER);
        return NULL;
    }

    if (iid == ITFID_IBase)
    {
        RTS_SETRESULT(pResult, ERR_OK);
        return pObj->pIBase;
    }
    /* CmpIoMgr 注册时会通过此分支获取 ICmpIoDrv 函数指针表 */
    if (iid == ITFID_ICmpIoDrv)
    {
        RTS_SETRESULT(pResult, ERR_OK);
        return pObj->pIoDrv;
    }

    RTS_SETRESULT(pResult, ERR_NOTIMPLEMENTED);
    return NULL;
}

/* =========================================================================
 * 2. ICmpIoDrv 核心驱动回调实现
 * ========================================================================= */
static RTS_HANDLE CDECL IoDrvCreate(RTS_HANDLE hIIoDrv, CLASSID ClassId, int iId, RTS_RESULT *pResult)
{
    IoDrvSimpleBus *pObj = (IoDrvSimpleBus *)hIIoDrv;
    pObj->nGainFactor = 1;
    pObj->nInFeedback = 0;
    pObj->nOutCommand = 0;
    RTS_SETRESULT(pResult, ERR_OK);
    return (RTS_HANDLE)pObj;
}

static RTS_RESULT CDECL IoDrvDelete(RTS_HANDLE hIoDrv, RTS_HANDLE hIIoDrv)
{
    return ERR_OK;
}

static RTS_RESULT CDECL IoDrvGetInfo(RTS_HANDLE hIoDrv, IoDrvInfo **ppIoDrv)
{
    return ERR_NOTIMPLEMENTED;
}

/**
 * 配置阶段：CmpIoMgr 传入设备树链表，驱动按 moduleType 认领并提取 XML 参数
 */
static RTS_RESULT CDECL IoDrvUpdateConfiguration(RTS_HANDLE hIoDrv, IoConfigConnector *pConnectorList, int nCount)
{
    IoDrvSimpleBus *pObj = (IoDrvSimpleBus *)hIoDrv;
    IoConfigConnector *pConn;

    if (pObj == NULL || pConnectorList == NULL)
        return ERR_PARAMETER;

    /* 查找 moduleType == 40100 的设备节点 */
    pConn = CAL_IoMgrConfigGetFirstConnector(pConnectorList, &nCount, MY_MODULE_TYPE);
    while (pConn != NULL)
    {
        /* 1. 认领该连接器节点 */
        CAL_IoMgrConfigSetDriver(pConn, pObj->pIBase);
        pObj->pConnector = pConn;

        /* 2. 读取 ParameterId = 3001 的增益系数 */
        IoConfigParameter *pParam = CAL_IoMgrConfigGetParameter(pConn, PARAM_ID_GAIN);
        if (pParam != NULL)
        {
            pObj->nGainFactor = (RTS_I16)pParam->dwValue;
        }

        /* 3. 点亮设备树绿色运行图标 */
        pConn->dwFlags |= (NDSTATE_CONFIGURED | NDSTATE_RUNNING);

        CAL_LogAdd(STD_LOGGER, COMPONENT_ID, LOG_INFO, ERR_OK, 0,
                   "[IoDrvSimpleBus] Config updated! GainFactor = %d", pObj->nGainFactor);

        pConn = CAL_IoMgrConfigGetNextConnector(pConn, &nCount, MY_MODULE_TYPE);
    }
    return ERR_OK;
}

/**
 * 映射阶段：将 ParameterId 1000 / 2000 的通道与驱动本地变量地址绑定
 */
static RTS_RESULT CDECL IoDrvUpdateMapping(RTS_HANDLE hIoDrv, IoConfigTaskMap *pTaskMapList, int nCount)
{
    IoDrvSimpleBus *pObj = (IoDrvSimpleBus *)hIoDrv;
    if (pObj == NULL || pTaskMapList == NULL)
        return ERR_PARAMETER;

    for (int i = 0; i < nCount; i++)
    {
        IoConfigTaskMap *pTaskMap = &pTaskMapList[i];
        for (RTS_UI16 j = 0; j < pTaskMap->wNumOfChannels; j++)
        {
            IoConfigChannelMap *pChan = &pTaskMap->pChannelMapList[j];
            if (pChan->pParameter != NULL && pChan->pParameter->pConnector == pObj->pConnector)
            {
                if (pChan->pParameter->dwParameterId == PARAM_ID_INPUT_FB)
                {
                    pChan->pbyDriverAddress = (RTS_UI8 *)&pObj->nInFeedback;
                }
                else if (pChan->pParameter->dwParameterId == PARAM_ID_OUTPUT_CMD)
                {
                    pChan->pbyDriverAddress = (RTS_UI8 *)&pObj->nOutCommand;
                }
            }
        }
    }
    return ERR_OK;
}

/**
 * 周期读输入：每个扫描周期开始前执行，把 nInFeedback 刷入 PLC 的 %IW
 */
static RTS_RESULT CDECL IoDrvReadInputs(RTS_HANDLE hIoDrv, IoConfigConnectorMap *pConnectorMapList, int nCount)
{
    IoDrvSimpleBus *pObj = (IoDrvSimpleBus *)hIoDrv;
    if (pObj == NULL || pConnectorMapList == NULL)
        return ERR_PARAMETER;

    /* 模拟物理硬件响应：输入反馈值 = 上周期收到的输出指令 * 配置的增益系数 */
    pObj->nInFeedback = (RTS_I16)(pObj->nOutCommand * pObj->nGainFactor);

    for (int i = 0; i < nCount; i++)
    {
        IoConfigConnectorMap *pConnMap = &pConnectorMapList[i];
        for (RTS_UI32 j = 0; j < pConnMap->dwNumOfChannels; j++)
        {
            IoConfigChannelMap *pChan = &pConnMap->pChannelMapList[j];
            if (pChan->pbyDriverAddress != NULL && pChan->pbyIecAddress != NULL)
            {
                CAL_IoMgrCopyInputLE(pChan, pChan->pbyDriverAddress);
            }
        }
    }
    return ERR_OK;
}

/**
 * 周期写输出：每个扫描周期结束后执行，从 PLC 的 %QW 取出指令存入 nOutCommand
 */
static RTS_RESULT CDECL IoDrvWriteOutputs(RTS_HANDLE hIoDrv, IoConfigConnectorMap *pConnectorMapList, int nCount)
{
    if (pConnectorMapList == NULL)
        return ERR_PARAMETER;

    for (int i = 0; i < nCount; i++)
    {
        IoConfigConnectorMap *pConnMap = &pConnectorMapList[i];
        for (RTS_UI32 j = 0; j < pConnMap->dwNumOfChannels; j++)
        {
            IoConfigChannelMap *pChan = &pConnMap->pChannelMapList[j];
            if (pChan->pbyDriverAddress != NULL && pChan->pbyIecAddress != NULL)
            {
                CAL_IoMgrCopyOutputLE(pChan, pChan->pbyDriverAddress);
            }
        }
    }
    return ERR_OK;
}

static RTS_RESULT CDECL IoDrvStartBusCycle(RTS_HANDLE hIoDrv, IoConfigConnector *pConnector)
{
    return ERR_OK;
}

static RTS_RESULT CDECL IoDrvScanModules(RTS_HANDLE hIoDrv, IoConfigConnector *pConnector,
                                         IoConfigConnector **ppConnectorList, int *pnCount)
{
    return ERR_NOTIMPLEMENTED;
}

static RTS_RESULT CDECL IoDrvGetModuleDiagnosis(RTS_HANDLE hIoDrv, IoConfigConnector *pConnector)
{
    return ERR_OK;
}

static RTS_RESULT CDECL IoDrvIdentify(RTS_HANDLE hIoDrv, IoConfigConnector *pConnector)
{
    return ERR_OK;
}

static RTS_RESULT CDECL IoDrvWatchdogTrigger(RTS_HANDLE hIoDrv, IoConfigConnector *pConnector)
{
    return ERR_OK;
}

/* =========================================================================
 * 3. 对象工厂与组件入口
 * ========================================================================= */
static IBase* CDECL CreateInstance(CLASSID cid, RTS_RESULT *pResult)
{
    if (cid == CLASSID_CIoDrvSimpleBus)
    {
        RTS_RESULT res;
        IoDrvSimpleBus *pObj = (IoDrvSimpleBus *)CAL_SysMemAllocData(COMPONENT_NAME, sizeof(IoDrvSimpleBus), &res);
        if (pObj == NULL)
        {
            RTS_SETRESULT(pResult, ERR_NOMEMORY);
            return NULL;
        }
        memset(pObj, 0, sizeof(IoDrvSimpleBus));

        /* 组装 IBase 虚函数表 */
        pObj->pIBase = &pObj->Base.Base;
        pObj->Base.bIEC = 0;
        pObj->Base.AddRef = Base_AddRef;
        pObj->Base.Release = Base_Release;
        pObj->Base.QueryInterface = Base_QueryInterface;

        /* 组装 ICmpIoDrv 虚函数表 */
        pObj->pIoDrv = &pObj->IoDrv.IoDrv;
        pObj->IoDrv.pBase = pObj->pIBase;
        pObj->IoDrv.IIoDrvCreate = IoDrvCreate;
        pObj->IoDrv.IIoDrvDelete = IoDrvDelete;
        pObj->IoDrv.IIoDrvGetInfo = IoDrvGetInfo;
        pObj->IoDrv.IIoDrvUpdateConfiguration = IoDrvUpdateConfiguration;
        pObj->IoDrv.IIoDrvUpdateMapping = IoDrvUpdateMapping;
        pObj->IoDrv.IIoDrvReadInputs = IoDrvReadInputs;
        pObj->IoDrv.IIoDrvWriteOutputs = IoDrvWriteOutputs;
        pObj->IoDrv.IIoDrvStartBusCycle = IoDrvStartBusCycle;
        pObj->IoDrv.IIoDrvScanModules = IoDrvScanModules;
        pObj->IoDrv.IIoDrvGetModuleDiagnosis = IoDrvGetModuleDiagnosis;
        pObj->IoDrv.IIoDrvIdentify = IoDrvIdentify;
        pObj->IoDrv.IIoDrvWatchdogTrigger = IoDrvWatchdogTrigger;

        IoDrvCreate((RTS_HANDLE)pObj, cid, 0, &res);
        RTS_SETRESULT(pResult, ERR_OK);
        return pObj->pIBase;
    }
    RTS_SETRESULT(pResult, ERR_FAILED);
    return NULL;
}

static RTS_RESULT CDECL DeleteInstance(IBase *pIBase)
{
    if (pIBase != NULL)
    {
        CAL_SysMemFreeData(COMPONENT_NAME, pIBase);
    }
    return ERR_OK;
}

DLL_DECL int CDECL ComponentEntry(INIT_STRUCT *pInitStruct)
{
    pInitStruct->CmpId = COMPONENT_ID;
    pInitStruct->pfExportFunctions = ExportFunctions;
    pInitStruct->pfImportFunctions = ImportFunctions;
    pInitStruct->pfGetVersion = CmpGetVersion;
    pInitStruct->pfHookFunction = HookFunction;
    pInitStruct->pfCreateInstance = CreateInstance;
    pInitStruct->pfDeleteInstance = DeleteInstance;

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
        case CH_INIT2:
        {
            RTS_RESULT res;
            s_pIBase = CreateInstance(CLASSID_CIoDrvSimpleBus, &res);
            if (s_pIBase != NULL)
            {
                /* 向 CmpIoMgr 注册驱动实例 */
                s_hIoDrv = CAL_IoMgrRegisterInstance(s_pIBase, &res);
            }
            break;
        }
        case CH_EXIT2:
        {
            if (s_hIoDrv != RTS_INVALID_HANDLE)
            {
                CAL_IoMgrUnregisterInstance(s_hIoDrv);
                s_hIoDrv = RTS_INVALID_HANDLE;
            }
            if (s_pIBase != NULL)
            {
                DeleteInstance(s_pIBase);
                s_pIBase = NULL;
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

### 四、 第三步：上位机配置与全链路联调验证

1. **部署 C 驱动**：编译出 `libIoDrvSimpleBus.so`（或 `IoDrvSimpleBus.dll`），加入 `CODESYSControl.cfg` 并重启 Runtime。
2. **安装设备描述 XML**：
* 打开 CODESYS IDE $\rightarrow$ 菜单栏 **`Tools` $\rightarrow$ `Device Repository...**` $\rightarrow$ 点击 **`Install...`** $\rightarrow$ 选中 `SimpleBusDevice.devdesc.xml`。如果 XSD 校验通过，列表中会出现 `SimpleBus 虚拟模拟量模块`。


3. **添加设备到工程**：
* 在左侧设备树右键 `Device` $\rightarrow$ `Add Device...` $\rightarrow$ 找到并添加 **`SimpleBus 虚拟模拟量模块`**。
* 双击该节点，在 **`Parameters`** 页签可以看到 XML 里定义的 `反馈增益系数 (GainFactor)`，默认值 `10`（可下拉切换为 `1` 或 `10`）。


4. **绑定 I/O 变量并运行测试**：
* 在 `PLC_PRG` 中声明两个全局变量或局部变量 `nCmd : INT := 5;` 和 `nFb : INT;`。
* 在设备节点的 **`I/O Mapping`** 页签中，把 `反馈输入值 (FbValue)` 绑定到 `PLC_PRG.nFb`，把 `控制输出值 (CmdValue)` 绑定到 `PLC_PRG.nCmd`。
* 按 `Alt + F8` 下载并启动（`F5`）：
* 设备树上的 `SimpleBus` 节点图标会立刻变成**绿色运行三角**（`NDSTATE_RUNNING` 生效）；
* 在线监控看到 **`nFb` 自动变成 `50**`（`5 * 10`）；在线把 `nCmd` 改成 `12`，`nFb` 会在下一个扫描周期立刻刷新为 `120`。





---

### 五、 本例程揭示的 3 个关键设计要点

1. **为什么 `IoDrvUpdateMapping` 里一定要判断 `pChan->pParameter->pConnector == pObj->pConnector`？**
* `CmpIoMgr` 传入的 `pTaskMapList` 包含整个控制器上所有驱动（EtherCAT、Modbus、本机 IO 等）的通道映射。驱动必须通过连接器指针比对，只认领属于自己的通道，绝不能动其他驱动的通道指针。


2. **“始终更新变量（Always update variables）”配置坑**：
* 在 CODESYS IDE 的 `I/O Mapping` 页面右下角，默认选项是“仅当变量在程序中使用时才更新”。如果你在 ST 程序里声明了变量并绑定了 I/O，但代码里一句都没读写它，编译器为了优化性能会跳过该通道的映射生成，导致 `IoDrvUpdateMapping` 里收不到这个通道。测试时要么在 ST 代码里引用该变量，要么将该选项设为 `Enabled 2 (always in bus cycle task)`。


3. **纯 C 虚函数表（`IBase_C` / `ICmpIoDrv_C`）结构**：
* 细看 `CreateInstance` 里的赋值，CODESYS 底层就是用结构体嵌套 + 函数指针手写了一套 COM/C++ 虚表。理解了这一段，你去看官方 SDK 里任何驱动源码（如 `IoDrvEtherCAT`、`IoDrvModbus`）都能直接看懂入口结构。


# 问：这个设备描述具体应该怎么写，每一部分都是什么意思？

编写 CODESYS 的设备描述文件（.devdesc.xml），本质上是在写一份给 IDE 看的“界面说明书”和给底层 C 驱动看的“数据合同”。它严格遵循官方的 DeviceDescription-1.0.xsd 语法规范，从上到下由 6 个核心区块 组成。

### 1. `<DeviceDescription>`：根节点与语法校验声明

每个 `.devdesc.xml` 的最外层都必须包裹在 `<DeviceDescription>` 中，并通过 `xmlns` 声明官方 XSD 命名空间：

```xml
<?xml version="1.0" encoding="utf-8"?>
<DeviceDescription xmlns="[http://www.3s-software.com/schemas/DeviceDescription-1.0.xsd](http://www.3s-software.com/schemas/DeviceDescription-1.0.xsd)" xmlns:xsi="[http://www.w3.org/2001/XMLSchema-instance](http://www.w3.org/2001/XMLSchema-instance)">
  <!-- 下面放具体内容 -->
</DeviceDescription>

```

* **作用**：CODESYS IDE 在 **Tools → Device Repository → Install** 导入该文件时，会严格按这个 `xsd` 规则校验标签拼写、属性和层级。任何一个标签写错或层级颠倒，安装时都会直接报错拒绝导入。

---

### 2. `<Types>`：自定义数据类型（可选，但很常用）

如果你的参数不只是简单的 `INT`、`WORD` 或 `BOOL`，而是需要**下拉选择框**或**按位拆分的故障字**，就在 `<Types namespace="local">` 里定义：

* **`<EnumType>`（枚举类型）**：在 IDE 的参数页会渲染成**下拉菜单**。
```xml
<Types namespace="local">
  <EnumType basetype="std:DINT" name="EnumGain">
    <Enum identifier="x1"><Value>1</Value><VisibleName name="local:gain1">1 倍增益</VisibleName></Enum>
    <Enum identifier="x10"><Value>10</Value><VisibleName name="local:gain10">10 倍增益</VisibleName></Enum>
  </EnumType>
</Types>

```


* **`<BitfieldType>`（位域类型）**：最常见的场景是把一个 16 位 WORD 故障字按位拆开。定义时注意两点：必须写 basetype 指定总位宽，内部 <Component> 从低位 Bit 0 开始按顺序递增排列。

    ```XML
    <Types namespace="local">
    <!-- 定义一个基于 WORD（16位）的位域类型 -->
    <BitfieldType basetype="std:WORD" name="FaultBits">
        <!-- Bit 0 -->
        <Component identifier="bOverVoltage" type="std:BOOL">
        <Default>false</Default>
        <VisibleName name="local:bitOV">过压故障</VisibleName>
        </Component>

        <!-- Bit 1 -->
        <Component identifier="bUnderVoltage" type="std:BOOL">
        <Default>false</Default>
        <VisibleName name="local:bitUV">欠压故障</VisibleName>
        </Component>

        <!-- Bit 2 -->
        <Component identifier="bOverCurrent" type="std:BOOL">
        <Default>false</Default>
        <VisibleName name="local:bitOC">过流故障</VisibleName>
        </Component>

        <!-- Bit 3（占位示例：如果协议中 Bit 3 保留、Bit 4 才有意义，中间必须补位） -->
        <Component identifier="bReserved3" type="std:BOOL">
        <Default>false</Default>
        <VisibleName name="local:bitRsv3">保留位 3</VisibleName>
        </Component>

        <!-- Bit 4 -->
        <Component identifier="bOverTemp" type="std:BOOL">
        <Default>false</Default>
        <VisibleName name="local:bitOT">过温故障</VisibleName>
        </Component>
    </BitfieldType>
    </Types>
    ```

    在 `<HostParameterSet>` 中作为输入通道引用：

    ```XML
    <Parameter ParameterId="1001" type="local:FaultBits">
    <Attributes channel="input" download="true" functional="false" onlineaccess="read" />
    <Default>0</Default>
    <Name name="local:faultName">模块故障位图</Name>
    </Parameter>
    ```

    * IDE 里的效果：在 I/O Mapping 页签中，这一个参数会变成一个可折叠的父行（可整体绑定一个 WORD 变量）；点开左侧加号后，会展开成 bOverVoltage、bUnderVoltage 等多行 BOOL 子通道，供用户单独绑定变量。
    * 底层 C 驱动细节：BitfieldType 里的成员位偏移由 IDE 在编译期展开。运行期调用 CAL_IoMgrCopyInputLE(pChan, pbyDriverAddress) 时，CmpIoMgr 会根据 pChan 里记录的位偏移自动完成按位或整字拷贝；如果协议高位还有未定义的 bit，通常只需定义到实际用到的最高位（且总位数不能超过 basetype 宽度，如 WORD 最多 16 位）。

* **`<StructType>`（结构体类型）**：用来把多个相关的配置项或一组通道数据打包成一个参数。与枚举和位域不同，<StructType> 不写 basetype 属性，直接列出各个字段即可。

    ```XML
    <Types namespace="local">
    <!-- 定义一个保护阈值配置结构体 -->
    <StructType name="ProtectConfig">
        <Component identifier="wOverVolt" type="std:WORD">
        <Default>288</Default>
        <VisibleName name="local:ovLimit">过压阈值 (0.1V)</VisibleName>
        </Component>

        <Component identifier="wUnderVolt" type="std:WORD">
        <Default>192</Default>
        <VisibleName name="local:uvLimit">欠压阈值 (0.1V)</VisibleName>
        </Component>

        <Component identifier="bEnableProtect" type="std:BOOL">
        <Default>true</Default>
        <VisibleName name="local:enProt">启用保护</VisibleName>
        </Component>
    </StructType>
    </Types>
    ```

    在 `<HostParameterSet>` 中作为配置参数引用：

    ```XML
    <Parameter ParameterId="3002" type="local:ProtectConfig">
    <Attributes channel="none" download="true" functional="false" onlineaccess="readwrite" />
    <Name name="local:protCfgName">保护阈值配置</Name>
    </Parameter>
    ```

* 默认值写法：各字段的初始值直接写在各自 `<Component>` 的 `<Default>` 里，外层 `<Parameter>` 上可以省略 `<Default>`。
* IDE 里的效果：当 channel="none" 时，在 Parameters 页签里会显示成可折叠的结构体行，展开后逐字段修改参数值；如果改成 channel="input" 或 channel="output"，则会在 I/O Mapping 页签中展开成多个对应类型的子通道。

* 底层 C 驱动细节（重点避坑）：
    * 上面这个 ProtectConfig 总数据长度为 2 + 2 + 1 = 5 字节（大于 4 字节）。在 C 驱动 IoDrvUpdateConfiguration 里调用 CAL_IoMgrConfigGetParameter(pConn, 3002) 拿到 pParam 后，不能读 pParam->dwValue，必须读 pParam->pValue 指针。
    * 如果把 bEnableProtect（BOOL）排在 WORD/DWORD 前面，C 编译器默认会在结构体中间插入对齐填充字节（Padding），导致强转结构体指针时字段偏移错位。建议在 XML 和 C 结构体中统一把大字节字段放前面，并在读取时核对 pParam->wLen（必要时按偏移逐字段拷贝或使用紧凑对齐）。
* **引用方式**：后续定义参数时，官方内置类型写 `type="std:INT"`，你自己在 `<Types>` 里定义的类型写 `type="local:EnumGain"`。

---

### 3. `<Strings>`：多语言字典（实现中英文切换）

用来把界面上显示的文字和 XML 逻辑结构解耦，支持同一份设备描述在中文、英文版 IDE 下自动切换显示语言：

```xml
<Strings namespace="local">
  <Language lang="zh-CHS">
    <String identifier="devName">SimpleBus 虚拟模拟量模块</String>
    <String identifier="gainName">反馈增益系数 (GainFactor)</String>
  </Language>
  <Language lang="en">
    <String identifier="devName">SimpleBus Virtual Analog Module</String>
    <String identifier="gainName">Feedback Gain Factor</String>
  </Language>
</Strings>

```

* **使用方式**：在 `<Name name="local:devName">默认备用文本</Name>` 中通过 `local:标识符` 引用。如果当前 IDE 是简体中文，就优先显示 `zh-CHS` 里的文本；找不到对应语言时，才显示标签中间写的默认备用文本。

---

### 4. `<Device>`：设备本体声明（身份证 + 目录信息）

`<Device hideInCatalogue="false">` 声明这是一个实体设备。其中 `hideInCatalogue="false"` 表示允许在 IDE 的“添加设备”弹窗里看到它（设为 `true` 则只供内部扫描或特定主站隐式引用）。它内部必须包含两块信息：

* **`<DeviceIdentification>`（设备唯一“身份证”三元组）**：
```xml
<DeviceIdentification>
  <Type>40100</Type>         <!-- 设备大类编号（自定义总线/IO 通常选 40000~49999 段） -->
  <Id>1001 0001</Id>         <!-- 厂商自定义唯一 ID（通常为 厂商ID + 设备ID 的十六进制） -->
  <Version>1.0.0.0</Version> <!-- 版本号，同一 Type+Id 可以共存多个 Version -->
</DeviceIdentification>

```


只要 `Type`、`Id`、`Version` 三者完全相同，IDE 就认为是同一个设备；如果你改了 XML 内容并重新导入，建议要么先在 Device Repository 卸载旧版，要么把 `Version` 升到 `1.0.0.1`。
* **`<DeviceInfo>`（目录展示信息）**：
包含 `<Name>`（设备名称）、`<Description>`（简介）、`<Vendor>`（厂商名，决定设备在弹窗里的分类目录）和 `<OrderNumber>`（订货号）。

---

### 5. `<Connector>`：连接器拓扑（连接 IDE 与 C 驱动的桥梁）

在 CODESYS 里，主站和从站之间是靠“连接器（插槽）”挂起来的：

```xml
<Connector connectorId="1" explicit="false" interface="MyVendor.SimpleBus" moduleType="40100" role="child">
  <InterfaceName name="local:devName">SimpleBus 接口</InterfaceName>
  <!-- 里面放 HostParameterSet -->
</Connector>

```

| 属性 | 含义与工程用途 |
| --- | --- |
| **`moduleType`** | **最核心的匹配键**。底层 C 驱动在 `IoDrvUpdateConfiguration` 中调用 `CAL_IoMgrConfigGetFirstConnector(pConnectorList, &nCount, 40100)`，就是靠这个数字认领属于自己的节点。 |
| **`role`** | 角色：`child` 表示自己是一个**从站/子模块**，插在别人的槽位上；`parent` 表示自己是一个**主站/总线**，下面可以继续挂其他子设备。 |
| **`interface`** | 接口名称字符串。**只有 `role="parent"` 的 `interface` 和 `role="child"` 的 `interface` 完全一致时**，IDE 才允许把该子设备挂到对应主站下面。 |
| **`connectorId`** | 当前设备内的连接器编号（从 `1` 开始递增，多网口或多插槽设备会有多个 `<Connector>`）。 |

---

### 6. `<HostParameterSet>` 与 `<Parameter>`：配置参数与 I/O 通道

这是你最常修改的部分。无论是 IDE 里 **`Parameters` 页签的配置项**，还是 **`I/O Mapping` 页签里的 `%I` / `%Q` 通道**，在 XML 里全都是用 `<Parameter>` 定义的，区别仅在于 `<Attributes>` 的写法：

```xml
<Parameter ParameterId="3001" type="local:EnumGain">
  <Attributes channel="none" download="true" functional="false" onlineaccess="readwrite"/>
  <Default>10</Default>
  <Name name="local:gainName">反馈增益系数 (GainFactor)</Name>
</Parameter>

```

* **`ParameterId`**：在当前 `<Connector>` 内必须唯一。底层 C 驱动通过 `CAL_IoMgrConfigGetParameter(pConn, 3001)` 读取配置参数，并在 `IoDrvUpdateMapping` 中通过 `pChan->pParameter->dwParameterId` 区分是哪个 I/O 通道。
* **`<Attributes>` 关键属性速查**：

| 属性 | 可选值与含义 | 对 IDE 和 C 驱动的影响 |
| --- | --- | --- |
| **`channel`** | `none` / `input` / `output` | `none`：纯配置参数，只出现在 **Parameters** 页；<br>`input`：输入通道，出现在 **I/O Mapping**（映射 `%I`）；<br>`output`：输出通道，出现在 **I/O Mapping**（映射 `%Q`）。 |
| **`download`** | `true` / `false` | 必须设为 `true`，IDE 才会在下载工程时把该参数打包进 `.app` 的 `IoConfig` 段传给底层驱动。 |
| **`functional`** | `true` / `false` | 通常设 `false`（普通数据参数）；设为 `true` 表示功能性控制参数。 |
| **`onlineaccess`** | `read` / `readwrite` / `none` | 控制在线模式下用户能否在 IDE 界面上看到或修改该参数值。 |

---

### 编写与调试 `.devdesc.xml` 的 3 个实用技巧

1. **保存编码必须为 UTF-8（无 BOM）**：带中文的 XML 如果被记事本存成 ANSI/GBK，导入时会直接报解析错误。
2. **改完 XML 别忘了在工程里“更新设备（Update Device）”**：在 `Device Repository` 重新安装新版 XML 后，旧工程里已经拖进设备树的节点**不会自动刷新**。必须右键设备树里的旧节点 → **`Update Device...`** 选中新版，再重新编译下载。
3. **养成用编号段管理 `ParameterId` 的习惯**：实际项目里通常会有几十上百个参数，建议像例程一样划定区间（例如：`1000~1999` 全放输入通道、`2000~2999` 全放输出通道、`3000~3999` 全放配置参数），这样在 C 代码 `IoDrvUpdateMapping` 里排查和分组处理会清晰得多。


# 问：CmpIoMgr中的这些函数都是通过事件的方式触发么？

**不是。** `CmpIoMgr` 里的函数（以及它转调到你驱动 `IoDrv` 里的回调）只有一小部分间接由事件驱动，其余大部分都是**直接函数调用**或**在线请求路由**。

按触发来源划分，主要分为以下 **4 类**：

| 触发方式 | 对应的典型 `CmpIoMgr` / `IoDrv` 函数 | 谁在触发 | 为什么用这种方式 |
| --- | --- | --- | --- |
| **1. 直接硬调用**<br><br>（生命周期 / 实时调度） | `IoMgrReadInputs`<br><br>`IoMgrWriteOutputs`<br><br>`IoMgrStartBusCycle` | **IEC 实时任务**（由 `CmpSchedule` 调度 `MainTask` 在执行用户代码前后直接调） | 高频周期运行（ms/μs 级），必须走最直接的函数指针调用，不能承受事件总线链表遍历的开销 |
| **2. 在线服务路由**<br><br>（IDE 人工操作） | `IoMgrScanModules`<br><br>`IoMgrGetModuleDiagnosis`<br><br>`IoMgrRead/WriteParameter` | **通信服务组件**（收到 IDE 的“扫描设备”、刷新状态灯、在线改参数等请求报文后分发） | 属于低频的“请求-响应”模式，哪台设备被点击了就精准路由给哪个 `CmpIoMgr` 接口，无需全系统广播 |
| **3. 事件/状态回调触发**<br><br>（应用状态切换） | `IoMgrUpdateConfiguration`<br><br>`IoMgrUpdateMapping`<br><br>（及停机清零输出等内部动作） | **`CmpApp`** 在下载工程、启动/停止 PLC 时发出通知（部分场景经 `CmpEventMgr` 事件，部分由 `CmpApp` 直接调用） | 应用状态变化属于低频状态迁移，解耦 `CmpApp` 与底层驱动管理 |
| **4. 驱动主动反调**<br><br>（工具函数库） | `IoMgrRegisterInstance`<br><br>`IoMgrConfigGetFirstConnector`<br><br>`IoMgrConfigGetParameter`<br><br>`IoMgrCopyInputLE / OutputLE` | **你的 `IoDrv` 驱动代码自己**在初始化或回调里主动调用 | 它们本质上是 `CmpIoMgr` 提供给驱动用的公共工具 API，就像 `printf` 一样，需要用时直接 `CAL_xxx()` 调即可 |

### 一句话区分

* **慢的、一对多的状态通知**（如 PLC 启动/停止）$\rightarrow$ 适合走 `CmpEventMgr` 事件总线。
* **快的、确定性的周期刷写**（`ReadInputs` / `WriteOutputs`）$\rightarrow$ 绝对不走事件总线，而是任务调度器直接调用。
* **查连接器、读参数、拷字节**（`IoMgrConfig*`、`IoMgrCopy*`）$\rightarrow$ 根本不是回调，而是你主动调用的 `CmpIoMgr` 工具函数。