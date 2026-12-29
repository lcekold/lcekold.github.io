用一条产线里最常见的场景来走一遍：**主站 PLC（`192.168.1.50`，Scanner）** 控制一台 **远程 I/O 模块（`192.168.1.10`，Adapter）**。

![EtherNETIP完整通信流程](../../../../img/ethernetip/EtherNETIP完整通信流程.png)

假设这个模块只干两件事：

* **输入（`T→O`）**：把光电传感器的状态上报给 PLC（打包在 `Input Assembly`，Instance `101`，共 4 字节）。
* **输出（`O→T`）**：接收 PLC 下发的电机/指示灯控制命令（打包在 `Output Assembly`，Instance `100`，共 4 字节）。

从上电到跑起来、再到正常断开，完整的 EtherNet/IP 通信过程一共 6 步：

1. **设备发现（ListIdentity）:** UDP 44818 | 广播，无需会话.
PLC 刚上电时不知道网线另一头有哪些设备，于是往局域网发一条 `ListIdentity (0x0063)` 广播包：

* **PLC 发出**（广播 `255.255.255.255:44818`）：`“局域网里谁是 EtherNet/IP 设备？”`
* **远程 I/O 回复**（单播回给 `192.168.1.50`）：`“我在这里，IP 是 192.168.1.10，厂商 ID xx，产品代码 xx，固件 v1.2。”`

*(如果工程里已经提前填死了从站 IP，这一步也可以跳过。)*


2. **建立 TCP 连接并注册会话（RegisterSession）:** TCP 44818 | 领到入场券.
PLC 主动向 `192.168.1.10:44818` 发起标准 TCP 三次握手，连上后立刻发一条 `RegisterSession (0x0065)` 请求：

* **PLC 请求**：封装头里 `Command = 0x0065`，`Session Handle = 0x00000000`（还没领到）。
* **远程 I/O 响应**：同意注册，并分配一个 4 字节编号 **`Session Handle = 0x00010002`**。

此后所有发往 `TCP 44818` 的报文，封装头里都必须带上这个 `0x00010002`。


3. **按需读信息或改参数:** TCP 44818 | 无连接显式 SendRRData (0x006F).
在开启实时 I/O 之前，PLC 可以顺手查一下模块的产品名称（`Identity 0x01 / Instance 1 / Attribute 7`）：

* **PLC 请求**：`SendRRData (0x006F)` → CPF 地址项 `0x0000`（空）→ CIP 服务 `0x0E (Get_Attribute_Single)` + 路径 `20 01 24 01 30 07`。
* **模块内部处理**：交给 **Message Router (`0x02`)**，查表转给 `Identity (0x01)`，取出产品名字符串。
* **远程 I/O 响应**：返回 `0x8E` + 状态 `0x00`（成功）+ 字符串 `"IO-Module-8DI8DO"`。

这一步**不需要**提前发 `Forward_Open`，即用即走。


4. **建立实时 I/O 连接（Forward_Open）:** TCP 44818 | 向 Connection Manager (0x06) 签合同.
接下来进入关键一步：PLC 通过 `SendRRData (0x006F)` 往模块的 **连接管理器（`0x06`）** 发一条 `Forward_Open (0x54)` 请求，把后面的周期 I/O 规矩一次谈妥：

* **绑定的打包区**：`O→T` 绑 Output Assembly `100`（4 字节数据 + 4 字节 `Run/Idle` 头）；`T→O` 绑 Input Assembly `101`（4 字节纯数据）。
* **节奏与超时**：`RPI = 10 ms`，`Timeout Multiplier = 16` → 只要 **160 ms** 没收到包，就判定断线并触发保护。
* **分配连接号（`Connection ID`）**：`O→T` 用 **`0x00001001`**，`T→O` 用 **`0x00002002`**。
* **连接模式**：单播（Unicast），独占输出控制权（`Exclusive Owner`）。

模块校验参数没冲突后，回复 `Forward_Open` 成功（状态 `0x00`），并启动定时器。


5. **周期性双向实时 I/O 交换:** UDP 2222 | 绕过封装头与消息路由器.
合同签完，双方立刻切到 **`UDP 2222`**，每 **10 ms** 互发一次精简的裸数据帧（没有 24 B 封装头，也没有 CIP 路径）：

1. **t = 10 ms（工件挡住光电传感器）**：远程 I/O 发出 `Conn ID = 0x00002002` + 序号 + 数据 **`01 00 00 00`**（第 0 位变 1，表示传感器触发）。
2. **t = 20 ms（PLC 逻辑决定启动传送带）**：PLC 发出 `Conn ID = 0x00001001` + 序号 + `Run/Idle = 0x00000001`（Run 状态）+ 数据 **`01 00 00 00`**（第 0 位变 1，驱动输出继电器吸合）。
3. **运行期间并行操作**：UDP 2222 狂刷数据的同时，第 2 步建立的 **`TCP 44818` 通道依然保持畅通**。如果此时你想查模块的温度、网口错误计数或故障码，随时可以继续走 TCP 发 `SendRRData`，两条路互不干扰。


6. **断开连接与注销会话:** TCP 44818 | 礼貌退出并释放资源.
停机或组态变更需要断开时，PLC 按反顺序清理：

1. 发 **`Forward_Close (0x4E)`**：通知 `Connection Manager (0x06)` 关闭 `0x00001001 / 0x00002002`，双方停止 `UDP 2222` 发包并释放 I/O 资源。
2. 发 **`UnRegisterSession (0x0066)`**：注销 `Session Handle = 0x00010002`。
3. 关闭 `TCP 44818` 连接。

*(如果是现场直接拔掉网线，来不及发这两条，双方会在 `10 ms × 16 = 160 ms` 后自动判定超时断开。)*


### 一句话串联记忆

> **UDP 44818 喊一声找到人 → TCP 44818 领入场券（Session）→ 按需读写参数 → 发 `Forward_Open` 谈好周期、长度和连接号 → 转去 UDP 2222 按周期狂刷裸 I/O → 最后 `Forward_Close` + `UnRegisterSession` 收场。**

对照前面给你生成的 **《EtherNet/IP 完整报文结构全景剖析器》**，你把左侧报文类型按 **`ListIdentity` → `RegisterSession` → `SendRRData (Get_Attr)` → `SendRRData (Forward_Open)` → `UDP 2222 隐式 I/O`** 的顺序点一遍，就能看到这个例子里每一步对应的真实字节流。