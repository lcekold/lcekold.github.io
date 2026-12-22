# 一、XML文件的作用是什么
XML（可扩展标记语言）文件的核心作用是作为**跨平台、自描述的结构化数据载体**，用来**将易变的配置与硬编码程序分离**、**标准化描述复杂设备模型**，以及在**不同编程语言和操作系统之间传递数据**。

在软件与嵌入式工业控制领域，它的作用主要体现在以下 4 个方面：

---

### 1. 充当工业设备的“电子说明书”（配置与程序解耦）

在工业自动化中，上位机软件（如 CODESYS IDE）需要管理成百上千种不同的 PLC、电源模块或总线从站，但上位机不可能为每款新硬件都重新修改一遍软件源码。

* **解决方式**：厂商只需随硬件提供一份设备描述 XML（如 CODESYS 的 `.devdesc.xml`、EtherCAT 的 ESI 文件或 PROFINET 的 GSDML 文件）。
* **实际效果**：上位机读取 XML 后，就能自动知道该设备有几个槽位、支持哪些参数（如 `ParameterId="3001"`）、每个故障位（如 `Bit13`）代表什么含义。日后硬件升级新增参数时，只需更新 XML 文件，上位机软件一行代码都不用改。

---

### 2. 打通不同语言与平台的数据壁垒（通用交换格式）

不同系统和编程语言在内存中的数据表示方式完全不同（例如有的 CPU 是大端序、有的是小端序；C 语言结构体有字节对齐问题，而 Python/网页前端没有指针概念）。

* **解决方式**：XML 采用纯文本和统一的字符编码（如 UTF-8）存储数据，完全屏蔽了底层硬件架构和编程语言的差异。
* **实际效果**：同一份 XML 文件可以同时服务多个端侧——例如一份 `DiagnosisDefines.xml`，既可以被底层的 C/C++ 组件用来查询故障描述，也可以被运行在 Linux 上的 Python Web 后端读取，用来在网页端渲染诊断提示信息。

---

### 3. 表达复杂的多层级树形结构

简单的配置文件（如 `.ini` 或 `CODESYSControl.cfg`）只能写平铺的 `键=值`（例如 `Baudrate=460800`），一旦遇到多层嵌套关系就会非常混乱。

* **解决方式**：XML 通过标签嵌套天然构成一棵树，既能用**属性**存编号和类型，也能用**子元素**表达包含关系。
* **实际效果**：非常适合描述“**机架 $\rightarrow$ 物理槽位 $\rightarrow$ 通信通道 $\rightarrow$ 具体寄存器参数**”这类具有严格父子归属关系的数据模型。

---

### 4. 支持严格的数据合法性校验（Schema 约束）

在工程配置中，填错一个参数类型或超出数值范围可能导致设备运行异常。

* **解决方式**：XML 可以配合 `.xsd`（XML Schema）规则文件使用，提前规定好某个标签必须出现几次、某个属性值必须是整数且范围在 `0~63` 之间。
* **实际效果**：配置工具在加载 XML 时就能自动执行语法与范围检查，在编译或下载前直接拦截非法配置，无需等到程序运行崩溃后再排查。

---

### 工程选型对比：XML、CFG 与 JSON 的分工

在实际嵌入式与工控开发中，这三种常见文本格式各有明确分工：

| 格式 | 核心特点 | 典型应用场景 |
| --- | --- | --- |
| **XML** | 结构严谨、支持命名空间与强类型校验、层级表达能力极强 | 工业设备描述（`.devdesc.xml`）、诊断字典、复杂软件工程文件（如 IAR 的 `.ewp`） |
| **CFG / INI** | 语法最简单、占资源极少、只适合扁平的键值对分组 | 运行时启动配置（如 `CODESYSControl.cfg` 中的组件加载清单） |
| **JSON** | 体积比 XML 更小、解析速度快、与网页前端天然兼容 | Web 前后端接口交互、物联网 MQTT 上报数据、轻量级日志记录 |

# 二、XML文件由什么组成

一个标准的 XML（可扩展标记语言）文件本质上是一个**树形结构的纯文本文件**，主要由以下 **6 个基本部分**组成：

---

### 1.1. XML 文件的 6 大核心组成部分

1. **XML 声明（XML Declaration）**
    * 位于文件的**第一行**，用来告诉解析器当前文档遵循的 XML 版本和字符编码格式（常见为 `UTF-8`）。
    * 示例：`<?xml version="1.0" encoding="UTF-8"?>`


2. **元素与标签（Elements & Tags）—— 文件的骨架**
    * XML 的基本数据单元，由**尖括号包围的标签**组成，分为两种写法：
    * **成对标签**：`<标签名>内容或子标签</标签名>`（结束标签必须带斜杠 `/`）。
    * **自闭合标签**：`<标签名 />`（当标签内部没有子内容时使用）。


* **树形层级与根元素**：标签之间可以层层嵌套形成“父子关系”，但整个文件有且只能有一个最外层的“根元素（Root Element）”包裹所有其他标签。


3. **属性（Attributes）—— 标签的附加特征**
    * 写在**开始标签内部**的 `属性名="属性值"` 键值对（一个标签可以有多个属性，用空格隔开）。
    * 通常用来存放 ID、类型、版本等元数据（例如 `<Parameter ParameterId="3001" type="uint16">`）。


4. **文本内容（Text / Character Data）—— 实际数据值**
    * 夹在 `<开始标签>` 和 `</结束标签>` 之间的纯文本字符串，代表该节点的具体值（例如 `<Name>XM-P60-C</Name>` 中的 `XM-P60-C`）。


5. **注释（Comments）**
    * 格式为 `<!-- 注释内容 -->`，仅供开发者阅读说明，XML 解析器在读取时会自动跳过（注意：注释内部不能出现连续两个减号 `--`）。


6. **命名空间、转义字符与 CDATA 区段（辅助语法）**
    * **命名空间（Namespace）**：通过 `xmlns="..."` 或带前缀的标签（如 `<ts:Parameter>`）区分不同规范下的同名标签，防止冲突（在工业设备描述 XML 顶部非常常见）。
    * **实体转义字符**：因为 `<`、`>`、`&`、`"`、`'` 被 XML 语法占用，如果文本里要表示这些符号，必须写成转义形式（如 `&lt;` 代表 `<`，`&amp;` 代表 `&`）。
    * **CDATA 区段**：格式为 `<![CDATA[ ... ]]>`，解析器会把里面的内容当作纯原样文本处理，不再解析其中的 `<` 或 `&`（常用于嵌入代码片段或大段说明文字）。



---

### 1.2 结构全景示例

下面是一段典型的设备参数配置 XML，标注了上述各个组成部分的位置：

```xml
<?xml version="1.0" encoding="UTF-8"?>                  <!-- 1. XML 声明 -->

<!-- 2. 注释：电源模块设备描述片段 -->
<DeviceDescription xmlns="http://www.3s-software.com/schemas/DeviceDescription-1.0.xsd"> <!-- 3. 根元素 + 命名空间属性 -->
  
  <DeviceInfo>                                        <!-- 4. 子元素（容器节点） -->
    <Name>XM-P60-C</Name>                             <!-- 5. 元素 + 文本内容("XM-P60-C") -->
    <Version>2.0.0.0</Version>
  </DeviceInfo>

  <Connector moduleType="106" interface="XJ.PowerBus"> <!-- 6. 带多个属性的元素 -->
    <Parameter ParameterId="3001" type="std:BOOL">
      <Name>TempUnitFahrenheit</Name>
      <Default>0</Default>
    </Parameter>
    <Channel name="Status" direction="input" />        <!-- 7. 自闭合空元素 -->
  </Connector>

</DeviceDescription>                                  <!-- 根元素结束标签 -->

```

---

### 1.3 手动修改 XML 时的 3 条硬性语法规则

XML 对格式要求极其严格（称为 **Well-Formed，良构性**），只要错一个符号，整个文件就会解析失败：

* **必须严格闭合且不能交叉嵌套**：所有打开的标签都必须关闭，且必须遵循“先开后关”的栈顺序——`<a><b></a></b>` 是非法的，必须写成 `<a><b></b></a>`。
* **严格区分大小写**：`<Version>` 和 `<version>` 会被视为两个完全不同的标签，开始和结束标签的大小写必须完全一致。
* **属性值必须加引号**：`ParameterId=3001` 会直接报语法错误，必须写成 `ParameterId="3001"`（双引号或单引号均可）。

# 三、Codesys中的XML构成

**CODESYS 官方对设备描述 XML（`.devdesc.xml`）的格式、标签名、层级顺序和数据类型都有严格的强制约定**。

CODESYS 官方发布了一份名为 **`DeviceDescription-1.0.xsd`** 的 XML Schema 规范文件。当你在 CODESYS IDE 中点击“工具 $\rightarrow$ 设备存储库（Device Repository）$\rightarrow$ 安装”导入 `.devdesc.xml` 时，IDE 会先用这份官方 `.xsd` 规则对 XML 做严格体检——哪怕写错一个标签名、漏掉必填属性（例如 `needsBusCycle` 拼写错误），或者节点顺序不对，都会直接报错拒绝导入。

*(注：只有项目里自己额外新增的业务配置文件，如供 Python 后端或 `CmpXMLParser` 读取的 `DiagnosisDefines.xml`，才是由团队自定义格式；所有导入 CODESYS 设备库的描述文件都必须严格遵守官方 XSD 规范。)*

---

### 3.1 官方约定：CODESYS 设备描述 XML 由哪几部分组成？

一个标准的 `.devdesc.xml` 以 `<DeviceDescription>` 为根节点，整体自上而下分为 **四大顶级区块**，其中最核心的是 `<Device>` 内部的 **五大子模块**：

#### 第一层：`<DeviceDescription>` 下的四大顶级区块

| 顶级标签 | 是否必填 | 核心作用 |
| --- | --- | --- |
| **`<Types>`** | 可选 | **自定义数据类型字典**：当标准基础类型（`BYTE`、`WORD`、`DINT` 等）不够用时，在此定义枚举（`enum`）、结构体（`struct`）或位域（`bitfield`，例如把一个 16 位错误字拆成 `Bit0` ~ `Bit13` 各自对应的含义）。 |
| **`<Strings>`** | 必填 | **多语言文本表**：集中存放设备名称、参数描述、错误位说明的编号映射（如 `<String id="Param3001">温度单位</String>`），支持按 `lang="zh-CHS"`、`lang="en"` 切换界面语言。 |
| **`<Files>`** | 可选 | **外部资源文件声明**：声明设备在 CODESYS 左侧设备树中显示的图标文件（`.ico`）路径。 |
| **`<Device>`** | **必填** | **设备主体定义（核心）**：完整描述该设备的身份编码、驱动依赖、总线接口、配置参数与 I/O 映射通道。*(若同一文件内还附带可插拔子模块，则与 `<Device>` 并列增加 `<Modules>` 区块。)* |

---

#### 第二层：`<Device>` 设备主体内部的五大核心组成

打开 `<Device>` 标签，内部按官方 Schema 顺序包含以下 5 个部分：

1. **`<DeviceIdentification>`（设备唯一身份证）**
    * **作用**：CODESYS 设备库和工程文件靠这组编码唯一锁定一款硬件。
    * **核心子标签**：
        * `<Type>`：设备大类编号（如控制器、总线主站、从站模块等）。
        * `<Id>`：由 **4 位厂商 ID + 4 位设备 ID** 组成（在设备库中全局唯一）。
        * `<Version>`：设备描述版本号（如 `2.0.0.0`），升级参数或新增错误位时必须同步递增版本号，避免与旧工程冲突。




2. **`<DeviceInfo>`（IDE 界面展示信息）**
    * **作用**：决定设备添加到设备存储库后，在软件界面里展示给用户看的信息。
    * **常见内容**：设备显示名称（`<Name>`）、供应商名称（`<Vendor>`）、默认树节点名（`<DefaultInstanceName>`）以及所属设备分类。


3. **`<DriverInfo>`（驱动与 IEC 库依赖声明）**
    * **作用**：告诉 CODESYS 编译器，当用户把这个设备拖进工程树时，上位机需要自动联动哪些驱动机制。
    * **常见内容**：
        * `<RequiredLib>`：自动往工程里添加指定的 `.library` 库文件。
        * `<FBInstance>`：自动在后台实例化某个功能块并绑定周期调度。
        * **纯 C 驱动的特殊情况**：如果底层完全由 Runtime 的 C 语言 `IoDrv` 组件接管（不依赖上层 IEC 功能块），这里就不需要配置 `<RequiredLib>` 和 `<FBInstance>`。




4. **`<Connector>`（总线接口、参数与 I/O 通道——最核心业务区）**
    * **作用**：定义设备“插在哪里”、“有哪些配置参数”以及“和 PLC 程序交换哪些 I/O 变量”。一个设备可以有多个 `<Connector>`（例如一个代表接上级主站，另一个代表向下带从站）。
    * **核心组成部分**：
        * **接口匹配属性**：`moduleType`（模块类型号，如 `106`，C 驱动代码通过该编号识别对应节点）、`interface`（接口协议名，只有父节点与子节点的 `interface` 字符串完全一致，IDE 才允许挂载）、`role`代表这个设备是父设备还是子设备、`connectorId`。
        * **`<HostParameterSet>`（参数与通道集合）**：内部由一条条 `<Parameter ParameterId="xxx">` 组成，主要分两类：
            * **配置参数（`parameter`）**：例如 `ParameterId="3001"`，用户在 IDE 界面设置后，编译下载时会传给 C 组件的 `IoDrvUpdateConfiguration` 读取。
            * **I/O 映射通道（`input` / `output`）**：显示在 IDE 的“I/O 映射”选项卡中，供 PLC 程序员直接绑定全局变量（如输入状态字、电压值、控制指令）。

5. **`<ExtendedSettings>`（扩展属性设置）**
    * **作用**：存放特定目标系统或总线的附加开关标志（例如是否支持在线扫描、是否需要总线周期任务 `needsBusCycle` 等）。



---

### 3.2 结构全景速览（标准骨架示例）

把上述各部分串起来，一份精简后的官方 `.devdesc.xml` 骨架如下：

```xml
<?xml version="1.0" encoding="utf-8"?>
<DeviceDescription xmlns="http://www.3s-software.com/schemas/DeviceDescription-1.0.xsd">

  <!-- 1. 自定义数据类型（如位域、枚举） -->
  <Types namespace="local">
    <BitfieldType basename="ErrBits" name="MyErrorBits">
      <Component identifier="Bit13" type="std:BOOL">
        <Default>false</Default>
      </Component>
    </BitfieldType>
  </Types>

  <!-- 2. 多语言显示文本 -->
  <Strings namespace="local">
    <Language lang="zh-CHS">
      <String identifier="DevName">XM-P60-C 电源模块</String>
    </Language>
  </Strings>

  <!-- 3. 设备主体 -->
  <Device>
    <!-- 3.1 唯一身份编码 -->
    <DeviceIdentification>
      <Type>4096</Type>
      <Id>1234 0002</Id>
      <Version>2.0.0.0</Version>
    </DeviceIdentification>

    <!-- 3.2 界面展示信息 -->
    <DeviceInfo>
      <Name name="local:DevName">XM-P60-C</Name>
      <Vendor name="local:Vendor">XINJE</Vendor>
    </DeviceInfo>

    <!-- 3.3 驱动信息（纯 C IoDrv 驱动无需 RequiredLib / FBInstance） -->
    <DriverInfo needsBusCycle="true" />

    <!-- 3.4 总线连接器 + 参数 + I/O 通道 -->
    <Connector moduleType="106" interface="XJ.PowerBus" connectorId="1">
      <HostParameterSet>
        <!-- 配置参数 -->
        <Parameter ParameterId="3001" type="std:BYTE">
          <Attributes channel="none" />
          <Default>0</Default>
        </Parameter>
        <!-- 输入通道（供 PLC 映射变量） -->
        <Parameter ParameterId="1000" type="local:MyErrorBits">
          <Attributes channel="input" />
        </Parameter>
      </HostParameterSet>
    </Connector>
  </Device>

</DeviceDescription>

```

---

### 3.3、 开发与修改时的核心注意点

* **修改 XML 必须同步升级 `<Version>**`：CODESYS IDE 会缓存已安装的设备描述。如果改动了参数或通道却不升级 `<Version>`（例如从 `1.0.0.0` 升到 `2.0.0.0`），重新安装时 IDE 可能会提示“设备已存在”或导致旧工程打开时参数错位。
* **XML 里的编号必须与 C 代码严格对齐**：`<DeviceIdentification>` 里的编号、`<Connector>` 里的 `moduleType`（如 `106`）、`<ParameterId>`（如 `3001`）以及通道数据的字节大小，必须与底层 `IoDrv` 组件代码里的常量完全一致，否则运行时会出现读不到参数或 I/O 数据偏移错乱的问题。