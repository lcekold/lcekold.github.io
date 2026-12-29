如果从协议栈和抓包的角度去分类，**EtherNet/IP 的报文类型**可以分成三个层次来看：**按通信模式分（最宏观）、按封装层命令分（`44818` 端口）和按 CIP 服务码分（最内层载荷）**。

---

### 一、按通信模式分（3 大类）

这是最核心的分类，前面已经打过交道了：

| 报文大类 | 端口 / 协议 | 特点 | 典型用途 |
| --- | --- | --- | --- |
| **1. 无连接显式报文**（Unconnected Explicit / UCMM） | TCP 44818 | 不需提前建链，用完即走，带完整 CIP 路径 | 偶尔读写参数、查诊断、发起 `Forward_Open` |
| **2. 有连接显式报文**（Connected Explicit / Class 3） | TCP 44818 | 需先 `Forward_Open`，带 `Connection ID` | 持续、高频地读写参数或标签 |
| **3. 隐式实时 I/O 报文**（Implicit / Class 1 或 Class 0） | UDP 2222 | 需先 `Forward_Open`，无封装头、无路径，只传裸数据 | 周期性/状态变化触发的实时 I/O 交换 |

*(注：设备发现 `ListIdentity` 属于封装层的 UDP 44818 广播报文，不进入 CIP 层。)*

---

### 二、按封装层命令分（TCP / UDP 44818 的 `Command` 字段）

在 24 字节封装头（Encapsulation Header）的头 2 个字节里，标准定义的封装命令主要有这 8 种（日常抓包高频出现的标粗了）：

| Command 码 | 名称 | 传输方式 | 作用说明 |
| --- | --- | --- | --- |
| `0x0000` | `NOP` | TCP | 空操作，常用于连接保活或测试 |
| `0x0004` | `ListServices` | TCP / UDP | 查询目标设备支持哪些服务（如是否支持 CIP 通信） |
| **`0x0063`** | **`ListIdentity`** | **UDP（主）/ TCP** | **广播发现局域网内的 EtherNet/IP 设备并获取身份信息** |
| `0x0064` | `ListInterfaces` | TCP / UDP | 查询设备提供的其他非 CIP 接口 |
| **`0x0065`** | **`RegisterSession`** | **TCP** | **注册会话，服务端分配 `Session Handle`** |
| **`0x0066`** | **`UnRegisterSession`** | **TCP** | **注销会话，主动断开** |
| **`0x006F`** | **`SendRRData`** | **TCP** | **发送无连接显式请求/响应（Request/Reply）** |
| **`0x0070`** | **`SendUnitData`** | **TCP** | **发送有连接显式数据（Class 3，无封装层确认）** |

> 隐式 I/O 报文走 `UDP 2222`，**没有** 24 字节封装头，因此不出现在上面这张 `Command` 表里，Wireshark 里直接用 `cipio` 过滤。

---

### 三、按内层 CIP 服务码分（常见动作）

当你点开 `SendRRData (0x006F)` 或 `SendUnitData (0x0070)` 往里看时，真正决定“这一包要干嘛”的是 CIP 的 **Service Code**（响应包的最高位 `bit 7` 会置 1，即请求码 `+ 0x80`）：

* **通用读写与控制**：
    * `0x01` **`Get_Attribute_All`** — 读取某个对象实例的全部属性
    * `0x0E` **`Get_Attribute_Single`** — 读取单个属性
    * `0x10` **`Set_Attribute_Single`** — 修改单个属性
    * `0x05` **`Reset`** — 复位对象或设备
    * `0x0A` **`Multiple_Service_Packet`** — 把多个请求打包在一条报文里一次发完（减少往返次数）


    * **连接管理（发给 `Connection Manager 0x06`）**：
    * `0x54` **`Forward_Open`** — 建立隐式 I/O 或 Class 3 有连接（单包数据 ≤ 511 字节）
    * `0x5B` **`Large_Forward_Open`** — 建立大容量连接（单包数据 > 511 字节）
    * `0x4E` **`Forward_Close`** — 主动断开连接



---

### 抓包时记这 4 个 Wireshark 过滤器就够了

* 找设备：`enip.command == 0x0063`
* 建会话：`enip.command == 0x0065`
* 看建链/报错：`cip.sc == 0x54 || cip.genstat != 0`
* 看实时 I/O：`cipio`
