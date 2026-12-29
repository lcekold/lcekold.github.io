EtherNet/IP 报文结构最大的一个特征是：**所有字段几乎都采用小端字节序（Little-Endian，低字节在前）**，并且根据通道不同，分成**两套完全不同的报文外壳**：

* **显式通道（TCP / UDP 44818）**：`以太网头 + IP头 + TCP/UDP头` + **24字节封装头 (Encapsulation Header)** + 命令数据 + **CPF 通用包格式** + **CIP 报文**。
* **隐式 I/O 通道（UDP 2222）**：`以太网头 + IP头 + UDP头` + **直接就是 CPF 通用包格式**（**没有** 24 字节封装头，极度精简）。

下面按字节逐层拆开看，你可以直接拿去和 Wireshark 的十六进制窗格对照。

![EthernetIP完整报文结构](../../../../img/ethernetip/EthernetIP完整报文结构.png)

---

### 一、显式通道报文（TCP / UDP 44818）

#### 1. 固定 24 字节封装头（Encapsulation Header）

只要走 44818 端口，最前面固定是这 24 个字节：

| 字节偏移 | 长度 | 字段名 | 作用说明 |
| --- | --- | --- | --- |
| `0..1` | 2 B | **Command** | 命令码，如 `0x0063`（ListIdentity）、`0x0065`（RegisterSession）、`0x006F`（SendRRData）、`0x0070`（SendUnitData） |
| `2..3` | 2 B | **Length** | 后面 **Command Specific Data** 的总字节数（不含这 24 B 头本身） |
| `4..7` | 4 B | **Session Handle** | 会话句柄（`RegisterSession` 时由服务端分配，后续通信原样带上） |
| `8..11` | 4 B | **Status** | 状态码，`0x00000000` 表示成功；非 0 表示封装层错误 |
| `12..19` | 8 B | **Sender Context** | 发送方上下文（客户端随便填，服务端原样带回，用来把请求和响应配对） |
| `20..23` | 4 B | **Options** | 选项标志位，常规固定为 `0x00000000` |

#### 2. 命令数据区（Command Specific Data）

最常用的 **`SendRRData (0x006F)`**（无连接显式）和 **`SendUnitData (0x0070)`**（有连接显式），紧跟在 24 字节封装头后面的结构是：

| 长度 | 字段名 | 说明 |
| --- | --- | --- |
| 4 B | **Interface Handle** | 接口句柄，CIP 固定为 `0x00000000` |
| 2 B | **Timeout** | 超时时间（秒，0 表示无特定超时） |
| 2 B | **Item Count** | 后面跟着多少个 CPF 项（通常为 **2**：1 个地址项 + 1 个数据项） |
| 变长 | **CPF Address Item** | 类型码（2 B）+ 长度（2 B）+ 数据。无连接用 **`0x0000`**（Null Address，长度 0）；有连接用 **`0x00A1`**（Connection-based，长度 4，内含 Connection ID） |
| 变长 | **CPF Data Item** | 类型码（2 B）+ 长度（2 B）+ **CIP 报文载荷**。无连接用 **`0x00B2`**（Unconnected Data）；有连接用 **`0x00B1`**（Connected Data，数据区最前面多 2 B 序号） |

#### 3. 最内层的 CIP 报文（请求 vs 响应）

这是真正表达“读/写哪个对象”的核心载荷：

* **CIP 请求（Request）**

| 长度 | 字段名 | 说明 |
| --- | --- | --- |
| 1 B | **Service Code** | 服务码（最高位 `bit 7` 为 `0` 表示请求），如 `0x0E`（读单属性）、`0x10`（写单属性）、`0x54`（Forward_Open） |
| 1 B | **Request Path Size** | 后面 EPATH 的长度，单位是 **Word（2 字节）**（例如 6 字节路径就填 `0x03`） |
| 变长 | **Request Path (EPATH)** | 目标对象路径，如 `20 01 24 01 30 07`（Class `0x01` / Instance `1` / Attribute `7`） |
| 变长 | **Request Data** | 服务附带的参数数据（如写属性的新值、`Forward_Open` 的参数块；读属性时为空） |

* **CIP 响应（Response）**

| 长度 | 字段名 | 说明 |
| --- | --- | --- |
| 1 B | **Reply Service** | 最高位 `bit 7` 置 `1`（即请求服务码 ` |
| 1 B | **Reserved** | 保留字节，固定 `0x00` |
| 1 B | **General Status** | 通用状态码，`0x00` 表示成功（常见错误：`0x05` 路径未知、`0x08` 不支持服务、`0x14` 属性不支持） |
| 1 B | **Additional Status Size** | 附加状态码长度（单位：**Word**），通常为 `0x00` |
| 变长 | **Additional Status** | 附加错误详情（仅在 `Additional Status Size > 0` 时存在） |
| 变长 | **Response Data** | 返回的实际数据（如读取到的属性值） |

---

### 二、隐式 I/O 通道报文（UDP 2222）

实时周期 I/O 包因为已经在 `Forward_Open` 阶段谈妥了连接参数，所以**直接砍掉了 24 字节封装头和所有 CIP 服务/路径头**，整个 UDP 载荷只有短短几段：

| 长度 | 字段名 | 说明 |
| --- | --- | --- |
| 2 B | **Item Count** | 通常为 **`0x0002`**（2 个 CPF 项） |
| 2 B | **Address Item Type** | **`0x8002`**（Sequenced Address Item） |
| 2 B | **Address Item Length** | 固定为 **`0x0008`**（8 字节） |
| 4 B | **Connection ID** | 由 `Forward_Open` 分配的连接号（`O→T` 与 `T→O` 各自独立） |
| 4 B | **Encapsulation Sequence Number** | 封装层包序号，每发一包递增 1（用于检测丢包/乱序） |
| 2 B | **Data Item Type** | **`0x00B1`**（Connected Data Item） |
| 2 B | **Data Item Length** | 后面 `CIP Sequence Count + (可选 Run/Idle) + I/O Data` 的总字节数 |
| 2 B | **CIP Sequence Count** | 16 位 CIP 数据序号（Class 1 隐式连接携带；如果是更精简的 Class 0 则没有这 2 字节） |
| 0 或 4 B | **32-bit Run/Idle Header**（可选） | 常见于 **`O→T`**（PLC 输出）方向：`bit 0 = 1` 表示 PLC 处于 Run，`0` 表示 Idle/停机 |
| 变长 | **Raw I/O Data** | 直接映射自 `Assembly (0x04)` 实例的连续裸字节数据 |

---

### 三、一个真实字节流示例（读设备产品名称）

假设我们要发一条无连接显式请求：**读取 `Identity (0x01)`、`Instance 1`、`Attribute 7`（Product Name）**，整个 TCP 44818 载荷的十六进制展开就是：

```text
# --- 24 字节 Encapsulation Header ---
6F 00                   # Command: 0x006F (SendRRData)
18 00                   # Length: 0x0018 (后面共 24 字节)
01 00 00 00             # Session Handle: 0x00000001
00 00 00 00             # Status: Success (0)
00 00 00 00 00 00 00 00 # Sender Context
00 00 00 00             # Options: 0

# --- SendRRData 固定头 (8 字节) ---
00 00 00 00             # Interface Handle: 0 (CIP)
00 00                   # Timeout: 0
02 00                   # Item Count: 2

# --- CPF Address Item (4 字节) ---
00 00                   # Type ID: 0x0000 (Null Address)
00 00                   # Length: 0

# --- CPF Data Item 头 (4 字节) ---
B2 00                   # Type ID: 0x00B2 (Unconnected Data)
08 00                   # Length: 8 字节 (后面的 CIP 报文长度)

# --- CIP 报文 (8 字节) ---
0E                      # Service: 0x0E (Get_Attribute_Single)
03                      # Path Size: 3 Words (6 字节)
20 01                   # Class: 0x01 (Identity)
24 01                   # Instance: 1
30 07                   # Attribute: 7 (Product Name)

```

看懂上面这 48 个字节（`24 + 8 + 4 + 4 + 8`），你在 Wireshark 里点开任何一条 `SendRRData` 显式报文都能一一对应起来；而 `UDP 2222` 周期 I/O 报文比它还要简单得多，只看 `Connection ID`、序号和后面的裸数据就行了。

# 问：CPF是什么，为什么要有CPF？

**CPF（Common Packet Format，通用包格式）** 是 EtherNet/IP 里用来把**不同类型的数据打包成统一格式**的“通用信封”，本质上就是一套典型的 **TLV（Type-Length-Value，类型-长度-值）** 结构。

---

### 一、CPF 长什么样？

不管里面装的是什么内容，CPF 的骨架永远只有三部分：

1. **Item Count（2 字节）**：告诉你“这个大包裹里一共装了几个小包裹”，通常是 `2`（1 个地址项 + 1 个数据项）。
2. **每一个 Item 的固定格式**：
* **Type ID（2 字节）**：这一项是什么类型（比如地址项还是数据项、有没有连接）。
* **Length（2 字节）**：后面紧跟的数据有多少字节。
* **Data（变长）**：真正的内容。



常见的 4 种 Item 类型只要认熟这几个就够用了：

| Type ID | 名称 | 装的是什么 | 常见场景 |
| --- | --- | --- | --- |
| **`0x0000`** | Null Address Item | 空的（长度固定为 `0`） | 无连接显式报文（`SendRRData`） |
| **`0x00A1`** | Connection-based Address Item | 4 字节 `Connection ID` | 有连接显式报文（`SendUnitData`） |
| **`0x8002`** | Sequenced Address Item | 4 字节 `Connection ID` + 4 字节封装序号 | 隐式实时 I/O（`UDP 2222`） |
| **`0x00B2`** | Unconnected Data Item | 无连接的 CIP 报文 | `SendRRData` 里的读写请求/响应 |
| **`0x00B1`** | Connected Data Item | 2 字节 CIP 序号 + 数据载荷 | `SendUnitData` 或 `UDP 2222` 实时 I/O |

---

### 二、为什么要有 CPF？（3 个核心原因）

如果没有 CPF，EtherNet/IP 就得为每一种通信场景（无连接显式、有连接显式、隐式 I/O、多播、未来新增的扩展功能）各自定义一套完全不同的报文头解析逻辑，写协议栈的人会非常痛苦。

有了 CPF 之后，直接解决了三个问题：

1. **把“给谁（地址）”和“内容（数据）”彻底解耦**
同一个解析函数，只需要先看 `Address Item` 的 `Type ID`，就能自动切换行为：
* 看到 `0x0000` → 无连接，直接把后面 `0x00B2` 的 CIP 请求交给 `Message Router`；
* 看到 `0x00A1` → 有连接显式，按 `Connection ID` 找到对应的 Class 3 连接；
* 看到 `0x8002` → 隐式实时 I/O，按 `Connection ID` 直接把 `0x00B1` 里的裸数据拷进对应的 `Assembly` 缓冲区。


2. **让 TCP 44818 和 UDP 2222 复用同一套打包/解包代码**
虽然显式通道多了 24 字节封装头、隐式通道砍掉了 24 字节封装头，但**最核心的载荷部分全都是 CPF**，写 C 语言协议栈时（比如 OpENer），收发解析逻辑可以高度复用。
3. **可扩展、向后兼容（TLV 的天然优势）**
以后如果协议想在包里多塞一个附加项（比如安全校验项、时间戳、厂商自定义信息），只需要新增一个 `Type ID` 放进 Item 列表里。老设备就算不认识这个新 `Type ID`，也能靠 `Length` 字段**精准跳过它**，不会导致整个报文解析错位崩溃。

一句话总结：**CPF 就像标准化的快递格口——不管里面寄的是“配置信件（显式）”还是“I/O 货物（隐式）”，全都按“类别 + 长度 + 内容”打包，收件方统一拆箱、各取所需。**

# 问：为什么有了这个地址项就一定要提前发Forward_Open建立好连接？不能发送这个报文的时候，根据地址项直接当场判断应该发到哪里，放到哪里么？

这里藏着一个最容易混淆的地方：**地址项（`0x00A1` 或 `0x8002`）里装的 `Connection ID`，并不是设备的“永久门牌号”，而是 `Forward_Open` 临时发的一张“号码牌”。**

在发 `Forward_Open` 之前，根本没有这个号码牌，从站也不知道该把它的数据放到哪块内存里。

至于你真正想问的那个更本质的问题——**“那为什么不干脆取消 `Forward_Open`，直接把 `Class 0x04 / Instance 100` 这种真实地址塞进每一包 `UDP 2222` 里，收到包当场判断往哪放？”**

在工业控制场景下，这么干会出 4 个大问题：

### 1. 谁有资格控制输出？（独占权 / 防冲突）

远程 I/O 模块或伺服驱动器最怕“两个主站同时发指令打架”。如果不需要提前建链、谁发包就当场执行，A 号 PLC 发“电机正转”，B 号调试电脑同时发“电机反转”，现场直接出事故。

* `Forward_Open` 本质上是一次“上锁登记”：从站的 `Connection Manager (0x06)` 会检查有没有人已经占用了这个输出 `Assembly`（例如 `Exclusive Owner` 独占连接），有人占了就直接拒绝第二个人，返回错误码 `0x0106`（所有权冲突）。

### 2. 网线断了怎么知道？（安全超时检测）

工业设备必须有“失联保护”：主站如果死机或断线，从站得在几十毫秒内把继电器断开、让电机停下来。

* 如果没有提前发 `Forward_Open` 约定好 **`RPI`（发包周期）** 和 **`Timeout Multiplier`（超时倍率）**，从站收到一包无连接数据后，根本不知道下一个包应该 2 ms 后到、100 ms 后到，还是主站只是发完这一次就不发了——也就没法启动看门狗做断线保护。

### 3. 参数校验和内存映射只做一次（实时性效率）

每次都带着真实路径进从站，从站就得每毫秒走一遍 `Message Router`：解析路径长度、查对象是否存在、校验权限、检查字节数对不对，开销大且耗时不稳定。

* 通过 `Forward_Open` **在启动时一次性把所有检查做完**（比如：你的 `O→T` 长度是不是 8 字节？有没有带 4 字节 `Run/Idle` 头？用单播还是多播？配置区 `Config Assembly` 怎么初始化？），然后分配一块固定缓冲区，发给你一个 4 字节整数 `Connection ID`。
* 后面 `UDP 2222` 周期包进来时，协议栈只做一次极快的查表（甚至直接匹配数组索引），就能把裸数据精准拷进对应的 `Assembly` 内存区。

### 4. 顺便说一句：其实“当场判断往哪放”的方式确实存在

**无连接显式报文（`SendRRData`，地址项 `0x0000`）干的就是这件事**——不发 `Forward_Open`，每包里自己带完整的 `Class / Instance / Attribute` 路径，从站当场拆开、查表、执行、回结果。

只是它只适合**偶尔读个参数、改个配置、查个故障码**；一旦涉及**高频实时 I/O 控制**，就必须靠 `Forward_Open` 先把“控制权、周期、超时、数据格式、内存映射”这份合同签好，再用一张轻量的 `Connection ID` 号码牌去跑高速通道。