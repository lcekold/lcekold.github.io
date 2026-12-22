![CODESYS解析XML的实现机制](../../../../img/codesys/运行时/Codesys组件解析XML的过程.png)

CODESYS 组件对 XML 的处理分为**两种完全不同的机制**，具体取决于 XML 的用途：

* **情况一：设备描述文件（`.devdesc.xml`）** —— **运行时组件并不直接解析 XML 文本**，而是由 CODESYS IDE 在编译下载时预先转为二进制结构体，运行时直接读取内存结构体。
* **情况二：运行时动态读取原始 XML 文件/报文** —— 组件通过调用系统内置的 **`CmpXMLParser`** 组件，采用流式事件驱动（SAX）方式逐标签解析。

---

### 一、 设备描述 XML（`.devdesc.xml`）：编译期转换 + 运行时读结构体

在开发主/从站驱动组件（`IoDrv`）时，虽然参数、通道和诊断位都定义在 `.devdesc.xml` 中，但控制器端的 C 组件**不会去读 `.xml` 原文件**，原因是为了节省嵌入式 CPU 算力和内存。

#### 1. 三步流转链路

1. **IDE 工程编译期（XML $\rightarrow$ 二进制配置块）**
当你在 CODESYS IDE 中添加设备、修改参数并下载工程时，IDE 会读取 `.devdesc.xml` 中的 `<Connector>`、`<Parameter>`（如 `ParameterId="3001"`）和 `<Channel>` 定义，将其编译打包成紧凑的二进制配置数据（`IoConfig`）随 Boot 工程一起下载到控制器。
2. **Runtime 启动期（`CmpIoMgr` 解包为 C 结构体）**
控制器启动加载应用时，I/O 管理器组件（`CmpIoMgr`）将二进制配置还原为内存中的链表结构（`IoConfigConnector` 和 `IoConfigParameter`）。
3. **驱动组件读取（`IoDrvUpdateConfiguration`）**
`CmpIoMgr` 调用你组件里的 `IoDrvUpdateConfiguration` 回调，直接把解析好的结构体指针传进来。组件只需按参数 ID 查表取值即可：

```c
STATIC RTS_RESULT CDECL IoDrvUpdateConfiguration(
    RTS_HANDLE hIoDrv, IoConfigConnector *pConnectorList, int nCount)
{
    /* 1. 查找属于本驱动的 Connector 节点 */
    IoConfigConnector *pConn = CAL_IoMgrConfigGetFirstConnector(
        pConnectorList, &nCount, MY_CONNECTOR_TYPE);

    while (pConn != NULL)
    {
        /* 2. 直接按 XML 中定义的 ParameterId 读取参数，无需解析 XML 字符串 */
        IoConfigParameter *pParam = CAL_IoMgrConfigGetParameter(pConn, 3001);
        if (pParam != NULL && pParam->dwValue != 0)
        {
            uint32_t val = *(uint32_t *)pParam->dwValue; // 获取参数值
        }
        pConn = CAL_IoMgrConfigGetNextConnector(pConnectorList, &nCount, MY_CONNECTOR_TYPE);
    }
    return ERR_OK;
}

```

---

### 二、 原始 XML 文件/字符串解析：基于 `CmpXMLParser` 的流式回调

如果你的组件需要在运行时主动解析一份真正的 XML 文件（例如自定义配置文件、网络接收的 XML 报文或诊断映射表），CODESYS Runtime 提供了专门的 **`CmpXMLParser`** 组件（底层基于开源 C 解析库 **Expat** 实现）。

#### 1. 为什么采用 SAX（事件驱动）而不是 DOM（树形加载）？

* **DOM 解析**会把整个 XML 文件一次性加载到内存并构建完整树结构，大文件极易耗尽嵌入式设备的堆内存。
* **SAX 流式解析**像“流水线扫描仪”一样逐字节读取 XML，每当遇到 `<开始标签>`、`文本内容` 或 `</结束标签>` 时，就触发一次你注册的 C 回调函数。内存占用极低（仅需几 KB 缓冲区）。

#### 2. 组件内解析 XML 的 4 个步骤

**第 1 步：在 `Dep.m4` 中声明依赖**
在组件的依赖文件中引入 `CmpXMLParserItf.m4`，向 `CmpMgr` 申请解析器接口：

```m4
USE_ITF(`CmpXMLParserItf.m4')
REQUIRED_IMPORTS(
    CreateXMLParser,
    SetXMLElementHandler,
    SetXMLCharacterDataHandler,
    ParseXML,
    FreeXMLParser
)

```

**第 2 步：编写三个核心 C 回调函数**
在你的 `.c` 文件中定义遇到标签头、标签尾和内部文本时的处理逻辑，并通过自定义的 `userData` 结构体记录当前解析到了哪一层：

```c
typedef struct {
    int in_error_tag;
    uint16_t current_code;
} MyXmlCtx;

/* 1. 遇到 <Tag attr1="val1" attr2="val2"> 时触发 */
static void CDECL OnStartElement(void *pUserData, const RTS_CWCHAR *pszName, const RTS_CWCHAR **ppszAttrs)
{
    MyXmlCtx *ctx = (MyXmlCtx *)pUserData;
    if (strcmp((const char *)pszName, "ErrorItem") == 0)
    {
        ctx->in_error_tag = 1;
        /* ppszAttrs 是以 NULL 结尾的键值对数组：attrs[0]是属性名，attrs[1]是属性值 */
        for (int i = 0; ppszAttrs[i] != NULL; i += 2)
        {
            if (strcmp((const char *)ppszAttrs[i], "code") == 0)
                ctx->current_code = (uint16_t)atoi((const char *)ppszAttrs[i + 1]);
        }
    }
}

/* 2. 遇到标签内部的纯文本内容时触发（注意：s 不是以 '\0' 结尾的，必须按 len 截取） */
static void CDECL OnCharacterData(void *pUserData, const RTS_CWCHAR *s, int len)
{
    MyXmlCtx *ctx = (MyXmlCtx *)pUserData;
    if (ctx->in_error_tag && len > 0)
    {
        /* 按 len 拷贝文本内容到目标结构体 */
    }
}

/* 3. 遇到 </Tag> 时触发 */
static void CDECL OnEndElement(void *pUserData, const RTS_CWCHAR *pszName)
{
    MyXmlCtx *ctx = (MyXmlCtx *)pUserData;
    if (strcmp((const char *)pszName, "ErrorItem") == 0)
        ctx->in_error_tag = 0;
}

```

**第 3 步：创建解析器并分块喂入数据**
从文件或缓冲区读取数据块，循环送入 `CAL_ParseXML`：

```c
void ParseMyConfigXml(const char *xmlBuf, size_t totalLen)
{
    MyXmlCtx ctx = {0};

    /* 1. 创建解析器实例（传入编码格式与上下文指针） */
    RTS_HANDLE hParser = CAL_CreateXMLParser(NULL);
    CAL_SetXMLUserData(hParser, &ctx);

    /* 2. 绑定标签回调与文本回调 */
    CAL_SetXMLElementHandler(hParser, OnStartElement, OnEndElement);
    CAL_SetXMLCharacterDataHandler(hParser, OnCharacterData);

    /* 3. 送入 XML 数据进行流式解析（最后一个参数 1 表示数据结束） */
    if (CAL_ParseXML(hParser, xmlBuf, totalLen, 1) != ERR_OK)
    {
        /* XML 语法错误或编码异常处理 */
    }

    /* 4. 释放解析器句柄 */
    CAL_FreeXMLParser(hParser);
}

```

---

### 三、 两种机制对比总结

| 对比维度 | 设备描述 XML（`.devdesc.xml`） | 通用数据/配置 XML |
| --- | --- | --- |
| **谁来解析 XML** | **CODESYS IDE**（上位机编译期完成） | **控制器 Runtime**（`CmpXMLParser` 组件） |
| **组件拿到的数据形态** | 已结构化的 C 结构体（`IoConfigConnector` / `IoConfigParameter`） | 原始字节流，通过回调函数逐个提取标签属性和文本 |
| **主要调用接口** | `IoDrvUpdateConfiguration` + `CAL_IoMgrConfigGetParameter` | `CAL_CreateXMLParser` + `CAL_ParseXML` |
| **典型应用场景** | 主从站参数配置、I/O 通道映射、设备识别码读取 | 动态加载业务 XML 配置文件、解析外部系统发来的 XML 报文 |