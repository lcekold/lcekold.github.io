学 EtherNet/IP 之前，先破掉新手最容易踩的第一个概念坑：**它名字里的 “IP” 不是 Internet Protocol，而是 Industrial Protocol（工业协议）**。

用一句话抓住它的本质：**EtherNet/IP = 标准以太网 + TCP/UDP/IP + CIP（通用工业协议）**。因为底层完全跑在标准网络栈上，你不需要买专用抓包盒或昂贵硬件，用普通网卡、开源协议栈和 Wireshark 就能从零学通——它的上手门槛比想象中低得多。

看上面这张图时，重点盯住最左边绿色那一列（`EtherNet/IP™`）和上方蓝色层（`CIP™`）的关系：

* **下半部分（绿色）**：负责把包送到对面——直接使用标准的 `Ethernet Physical Layer`、`Ethernet CSMA/CD`、`Internet Protocol` 和 `TCP/UDP`。
* **上半部分（蓝色）**：才是协议的灵魂 `CIP™`，包含连接管理（`Connection Management, Routing`）、显式与 I/O 消息（`Explicit and I/O Messages`）、对象库（`Object Library`）以及上层行规（`I/O`、`Motor Control`、`CIP Motion™`、`CIP Safety™` 等）。学会 CIP，旁边黄/灰/蓝绿色的 `DeviceNet™`、`ControlNet™`、`CompoNet™` 也就顺带懂了一大半。

---

学这类工业协议，**最忌讳一上来硬啃几千页的英文规范书**。更顺手的顺序是：**先立概念 → 记对象模型 → 零成本搭环境 → 抓包看懂完整握手 → 读懂 EDS 组态 → 按方向深入**。按下面 6 步推进即可：

1. **建立全局直觉：角色与双通道:** 约 1–2 天 | 先不碰报文十六进制细节.
先把通信双方是谁、数据走哪条路搞清楚：

    * **设备角色**：主动发起连接、像主站一样的叫 **Scanner（扫描器）** 或 **Originator（发起方，简称 O）**；被动提供数据、像从站一样的叫 **Adapter（适配器）** 或 **Target（目标方，简称 T）**。
    * **两条核心通道**：EtherNet/IP 把流量拆成**显式报文（Explicit Messaging，端口 44818）**和**隐式报文（Implicit / I/O Messaging，UDP 端口 2222）**。前者管配置、诊断、按需读写；后者管周期性、对实时性有要求的 I/O 刷写。
    * **先扫盲两个高频词**：**RPI（Requested Packet Interval）** 就是你跟对方约定的发包周期（常见 1–100 ms）；**超时倍率（Timeout Multiplier）** 决定丢几个包后判定断线。


2. **吃透 CIP 的核心思想：一切皆对象:** 约 2–3 天 | 这是看懂所有报文的前提.
学过 Modbus 寄存器的人，切到 EtherNet/IP 会觉得耳目一新——它不是靠“第 40001 号地址”寻址，而是面向对象的。

    记住这条寻址链：**节点（IP 地址）→ Class ID（类）→ Instance ID（实例）→ Attribute ID（属性）**，再配一个 **Service Code（服务码，相当于“读/写/打开/关闭”等动词）**。

    * 重点理解 **Assembly（汇编对象，Class `0x04`）**：实际工业 I/O 不可能每个布尔量都单独发一个包，Assembly 就像一个“打包盒”，把散落在设备内部不同对象的数据拼成一整块输入区、输出区或配置区，方便隐式 I/O 每个周期一口气打包发走。
    * 顺手背下下面表格里的 **6 个标配对象** 和常用服务码（`0x01 Get_Attribute_All`、`0x0E Get_Attribute_Single`、`0x10 Set_Attribute_Single`）。


3. **零成本搭一套本机实验环境:** 约半天 | 不需要等手头有真实 PLC.
别停留在看文档阶段，直接在电脑或开发板上跑起一套仿真闭环：

    * **模拟从站（Adapter）**：拉取开源 C 语言协议栈 **OpENer**（支持 Linux、Windows 和 Docker 编译运行），就能在本机起一个标准的 EtherNet/IP I/O 从站。
    * **调试工具（无须 EDS 就能发报文）**：Windows 上装免费的 **Molex EtherNet/IP Tool**（例如 v2.6.1，自带快捷方式带 `/DEV` 参数还可开启更多调试标签页），用来发显式报文、浏览 CIP 对象属性。
    * **脚本发包**：用 Python 安装 **pycomm3**（其中的 `CIPDriver` 可连接任意 EtherNet/IP 设备做设备发现、`Forward_Open` 和通用 CIP 报文，`LogixDriver` 用于读写罗克韦尔 PLC 标签）或 **cpppo**。
    * **抓包分析**：安装 **Wireshark**（内置 `enip`、`cip`、`cipio` 解析器；Windows 上勾选自带的 Npcap）。


4. **用 Wireshark 对照看懂一次完整通信:** 约 3–5 天 | 从“雾里看花”到“开窍”的关键一步.
**关键操作**：必须在建立连接之前启动 Wireshark 抓包，否则 Wireshark 看不到 `Forward_Open` 协商过程，就无法把后面的 `UDP 2222` 数据包关联到对应设备。

    用过滤器按顺序追踪完下面 5 步，你的理解就扎实了：

    1. **设备发现**：过滤 `enip.command == 0x0063`，看 `ListIdentity` 广播响应里返回的厂商 ID、设备类型和固件版本。
    2. **注册会话**：过滤 `enip.command == 0x0065`（`RegisterSession`），记下服务端分配的 `Session Handle`。
    3. **非连接显式读写**：过滤 `enip.command == 0x006f`（`SendRRData`），观察读取 `Identity (0x01)` 的请求与响应包结构。
    4. **建立 I/O 连接**：过滤 `cip.sc == 0x54`（`Forward_Open`），重点看 **O→T / T→O Connection ID**、**RPI**、单播/多播参数以及 **Connection Path**；排错时顺便加 `cip.genstat != 0` 查失败原因（最常见的是 `0x0106` 所有权冲突和 `0x0107` 路径错误）。
    5. **周期交换与断开**：过滤 `cipio` 看 `UDP 2222` 的裸 I/O 载荷（里面没有 CIP 服务头，只靠 `Connection ID` 和递增的 `Sequence Count` 识别），最后看 `Forward_Close (0x4E)` 和 `UnRegisterSession (0x0066)`。


5. **读懂 EDS 文件与连接配置:** 约 2–3 天 | 衔接实际工程联调.
抓包通了之后，就可以看懂实际设备怎么“自我介绍”并连上控制器了：

    * **EDS（Electronic Data Sheet）** 是符合 ISO 15745 Part 4 的纯文本 INI 风格文件。去 ODVA 官网免费注册账号，下载官方的 **EZ-EDS** 工具，打开任意一份工业设备的 `.eds` 文件，重点看 `Assembly Objects` 和 `Connection Manager` 两个区段，对照它们理解“字节长度和实例号是怎么配出来的”。
    * 分清 3 种常见 I/O 连接类型：**Exclusive Owner**（独占输出控制权）、**Input Only**（只收输入不发输出）、**Listen Only**（旁听别人已建立的输入流，常用于第三方监控）。
    * 了解触发模式（**Cyclic 周期** / **Change of State 状态变化** / **Application Triggered**）以及单播与多播的区别。


6. **按你的真实目标分流深入:** 长期进阶 | 选一条主线往下挖.
走到这一步你已经超过普通入门者了，接下来不必什么都学，按方向挑一块啃：

    * **偏现场集成 / 组网排障**：去练真实 PLC 与伺服、变频器或远程 IO 模块联调，并补齐交换机与工业网络特性——比如 **ACD（地址冲突检测）**、**DLR（设备级环网，Class `0x47`）**、**QoS（`0x48`）**、**LLDP**、**CIP Sync / IEEE 1588 PTP（`0x43`）**，以及多播流量隔离和 **CIP Security（TLS/DTLS，端口 2221）**。
    * **偏固件 / 协议栈开发**：配合 ODVA 免费发布的 **`PUB00213R0`（Quick Start for Vendors Handbook）**，直接读 **OpENer** 源码目录——`enet_encap`（封装层）、`cip`（核心层）、`cip_objects`（对象实现）、`ports`（平台适配层），理解状态机与对象注册机制。
    * **偏上位机采集 / 网关开发**：重点研究 `pycomm3` 等库如何处理会话重连、分片读取和数据结构编码；如果对接罗克韦尔 PLC，再单独学习它的**符号标签（Tag）扩展服务**（如 Read/Write Tag）。


---

### 入门必备两张速查表

**1. 显式报文 vs 隐式报文**

| 对比维度 | 显式报文 (Explicit Messaging) | 隐式报文 (Implicit / I/O Messaging) |
| --- | --- | --- |
| **默认端口与协议** | TCP 44818（发现等也用 UDP 44818） | UDP 2222 |
| **通信模式** | 客户端/服务器（请求-响应） | 生产者/消费者（单播或多播） |
| **实时性** | 非实时、按需触发 | 高实时、按 `RPI` 周期或状态变化触发 |
| **封装指令/特征** | `SendRRData (0x006F)` 非连接、`SendUnitData (0x0070)` 有连接，报文中自带服务码和对象路径 | 由 `Forward_Open (0x54)` 预先约定含义，周期包内只剩 `Connection ID`、序号和裸 I/O 数据 |
| **典型用途** | 设备发现、参数配置、故障诊断、建立连接 | PLC 与 IO 模块、驱动器之间的实时过程数据交换 |

**2. 最先要认熟的 6 个 CIP 标配对象**

| 对象名称 | Class ID | 一句话记住它干什么 |
| --- | --- | --- |
| **Identity** | `0x01` | 设备“身份证”：厂商 ID、设备类型、产品代码、固件版本、序列号、状态字 |
| **Message Router** | `0x02` | 设备内部“前台分拣员”：把收到的显式请求转发到对应的目标对象 |
| **Assembly** | `0x04` | “数据打包盒”：把多个属性拼成连续的输入/输出/配置块供 I/O 通信使用 |
| **Connection Manager** | `0x06` | “连接大管家”：处理 `Forward_Open` 和 `Forward_Close`，管理连接生命周期 |
| **TCP/IP Interface** | `0xF5` | 网络参数配置：IP 地址、子网掩码、网关、DHCP/BOOTP/静态方式及组播设置 |
| **Ethernet Link** | `0xF6` | 物理网口状态：速率、双工模式、链路状态和媒体错误计数 |

---

### 新手最容易踩的 3 个坑

* **把“厂商扩展”当成“协议标准”**：网上很多中文教程一上来就教怎么读写罗克韦尔 PLC 的 `Tag`（标签名），容易让人以为所有 EtherNet/IP 设备都靠 Tag 通信。其实那是罗克韦尔针对 Logix 系列的扩展服务，**通用标准靠的是 `Class / Instance / Attribute` 和 `Assembly`**。先学通用标准，后面看任何品牌都不会晕。
* **忽视安全与组播边界**：标准 EtherNet/IP 的 `TCP 44818` 默认**没有任何身份认证**，能连通该端口的主机几乎就能读取信息甚至发控制命令，切忌裸露在公网或办公网里。同时，隐式多播默认会使用 `239.192.1.0/24` 网段，在非受控交换机或没做网段隔离的情况下，很容易变成广播风暴拖垮整个局域网。
* **抓包时序不对**：发现 `UDP 2222` 抓到一堆二进制字节却解不出归属设备时，大概率是因为你先上电连上了设备、后来才点的 Wireshark 开始抓包。重启一下连接，把 `Forward_Open` 完整录进去就行。