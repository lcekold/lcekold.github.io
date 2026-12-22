# EtherCAT 冗余方案

## 1.1 线缆冗余（Cable Redundancy）

EtherCAT 的高可用性分两个层次：线缆冗余（Cable Redundancy）工作在链路级，用环形接线容忍网线或从站单点失效；主站冗余（MainDevice Redundancy）工作在控制器级，用双机热备容忍主站自身失效。两者针对不同的单点，可以按需叠加，本节讨论线缆冗余。

### 1.1.1 线缆冗余的作用

EtherCAT 官方支持线型（line）、树型（tree）、星型（star）及其任意组合，组合中提供分支（drop line）。线型结构简单、传输效率最高，是现场使用最多的接法，如下图。

![EtherCAT 线型连接](../../../../img/ethercat/冗余/Ethercat线形连接.jpg)

线型接线简单、走线灵活、便于现场设备布局与维护，但它的可用性建立在整条线路均完好这一假设上。自动化产线长时间运行，线缆老化、安装连接不严谨、机械拉扯都会造成断点：假设第 1 个 IO 卡与第 2 个 IO 卡之间的网线断了，第 1 个 IO 卡之后的设备就不再参与通信，如下图。这就是线缆冗余要消除的单点失效——线型拓扑下任意一处断线，都会使断点之后的所有从站退出通信。

![线型连接线缆断连](../../../../img/ethercat/冗余/线形连接线缆断连.jpg)

线缆冗余通过把最后一个从站的 OUT 端口接回主站的第二个以太网口，使线型网络闭合为环，从而在不增加有源基础设施（不需要交换机、集线器）、不改造从站的前提下，让一次线缆断连不影响系统继续运行。需要说明的是，官方并不把“环型”列为一种独立拓扑，而是表述为“线型拓扑为线缆冗余而扩展成环”；正文说到“环形拓扑”时，指的就是这种为冗余而闭合的线型网络。

（来源：ETG 官网《EtherCAT Technology》；ETG 中文站对应章节；ETG 官方中文宣传册）

### 1.1.2 线缆冗余的接线方法

线缆冗余只需在环尾增加一根网线：把最后一个从站的 OUT 端口接回主站的第二个（冗余）以太网口，如下图。

![线缆冗余方案](../../../../img/ethercat/冗余/线缆冗余方案.jpg)

官方对这一方案的表述有三个要点：从站无需任何改造，它们甚至不知道自己在冗余网络中运行；主站只需要第二个以太网口；不需要交换机、集线器等有源基础设施。因此成本增量基本等于一根网线、主站一个网口，以及主站侧的冗余功能授权（见 1.1.5）。

需要注意的是，从站必须落在环内。接在分支线或耦合设备（coupler，例如 EK1122）后面的从站不在冗余回路内，该区段的断线不受保护。单个 EtherCAT 网段最多可连接 65,535 个设备；官方把分支称为 drop line，经分支接入的设备不在冗余环内。

（来源：ETG 官网《EtherCAT Technology》“Flexible topology”与“Functional Principle”两节；KINGSTAR 缆线冗余说明）

### 1.1.3 线缆冗余的工作原理

线缆冗余由从站与主站两部分配合完成：从站控制器（ESC，EtherCAT Slave Controller）发现某个网口链路断开后，把帧沿原路折返，这是硬件行为；主站协议栈自始至终向两个网口同时发帧，把两帧数据合并、把两帧的 WKC（Working Counter，工作计数器）相加来校验，这是软件行为。两者配合，断线在一个通信周期内即被绕过。

#### （1）端口控制与链路状态

每个 EtherCAT 从站控制器（ESC）提供两个以太网端口。端口之间的通断由数据链路层（DL）的 DL Control 寄存器（0x0100–0x0103，每个端口 2 bit）设定，档位为 auto、auto-close、always open、always closed；端口当前的物理链路、环路开闭与通信建立情况由 DL Status（0x0110–0x0111）给出。默认档位为 auto：两个端口都有链路时保持连通，任一端口链路断开时立即封闭该端口，使帧沿原路折返。Lost Link Counter（0x0310–0x0313）记录断链次数，仅在 auto 或 auto-close 档计数；RX Error Counter（0x0300–0x0307）记录收帧错误次数。冗余的判据是这组端口状态，而不是帧是否按时到达，主站软件不参与这一判定。

（来源：TI PRU-ICSS EtherCAT 从站 ESC 寄存器表；ETG 官网《EtherCAT Technology》）

![线缆冗余原理](../../../../img/ethercat/冗余/线缆冗余原理.jpg)

#### （2）正常运行时：双端口发帧与环回

冗余模式下，主站自始至终向两个网口同时发出两份初始内容相同的帧。其中只有处理方向（processing direction）上的那一帧会被沿途 ESC 处理并携带从站数据，另一个方向的帧不被修改，返回主站时也不携带从站数据。处理方向的帧穿过从站 1 至从站 N 后，从冗余端口回到主站，携带全部从站数据。

主站并不是先发现接收异常、再切换为双向发送。两个网口同时发帧是冗余模式的常态，断线只是让两个方向的帧提前折返，主站要做的是合帧与 WKC 相加校验。

（来源：TwinCAT 3 InfoSys《Redundancy Mode》；Beckhoff InfoSys《EtherCAT System Documentation》The principle 页）

#### （3）断线时：断点两侧的端口折返

网线断开后，断点两侧端口的物理链路变为 Link Down，两侧 ESC 按 auto 档封闭端口，两个方向的帧分别从断点折返，各自回到主站的两个网口。IO 卡 1 与 IO 卡 2 之间的线缆断开后，两个断口仍与各自的从站相连，折返之后通信线路变成两条支线，设备仍可正常通信、软件层继续控制运行。

![断线后两端口各自 auto 档折返](../../../../img/ethercat/冗余/冗余图-1.1.3-断线回折示意.png)

（来源：ETG 官网《EtherCAT Technology》1.7；TI ESC 寄存器表）

#### （4）恢复后：合帧与 WKC 校验

主站协议栈把两个网口收到的数据合并为一份完整过程数据，并把两帧的 Working Counter 相加作为校验；伙伴帧未按预期返回时，按冗余故障处理，采取降级或告警。故障由主站协议栈中的软件附加组件检测。

EtherCAT 帧里没有“期望 WKC”这个字段。WKC 由主站以 0 发出，期望值是主站软件内部的一个总量，一对帧（主口加冗余口）只维护一份，既不随帧发送，也不按帧拆分，因此“单帧 WKC 与期望值对不上就报错”在协议层不会发生。环完整时，处理方向那一帧的 WKC 等于全部从站处理次数之和，另一方向那一帧为 0：它发出即为 0，且 ESC 只在以 A 口为输入口时才递增，反向只透传不处理。

IgH/EtherLab 开源主站的源码中，该变量为 pair->expected_working_counter，取值为 used[EC_DIR_OUTPUT] * 2 + used[EC_DIR_INPUT]，算的是整环总量，没有除以 2 或按帧拆分的逻辑；备份帧只是主帧的逐字节拷贝。校验发生在合并之后，粒度是整个数据报：两帧 WKC 累加后再与期望值比较，得到 EC_WC_COMPLETE、EC_WC_INCOMPLETE、EC_WC_ZERO 三态；单帧层面只判是否收到，WKC 是多少都先累加，这就是单帧对不上却不报错的原因。

断线后两帧在断点两侧各自折返，覆盖互不重叠的两段，每个从站恰好被其中一帧处理一次，因此相加仍等于期望值。主站察觉断线的依据是备用链路 WKC：无故障时备用链路 WKC 恒为 0，一旦大于 0，IgH 打印“Domain %u: Redundant link in use!”。

acontis 的抓包记录给出了另一条旁证：使用线缆冗余时从主线抓包，Working Counter 与 PDO（Process Data Object，过程数据对象）恒为 0，必须从冗余线一侧抓包才能看到真实的 WC 与 PDO。

两帧 WKC 相加后校验并非所有主站都如此：acontis 与 IgH 是相加，SOEM 是择一加重发合并、从不相加，TwinCAT 公开文档只写两帧 combined again，未逐字说明内部算法。断线后两帧之和仍等于总期望值，是由上述原文合成的推论，未找到文档原句。

（来源：Beckhoff InfoSys《EtherCAT System Documentation》SyncUnits setup 页、Default settings 页；TwinCAT 3 | I/O《Redundancy Mode》；IgH EtherLab 源码 master/datagram_pair.c、master/domain.c；acontis FAQ2008；SOEM 源码 oshw/linux/nicdrv.c）

![EtherCAT 帧捕获](../../../../img/ethercat/冗余/EtherCAT帧捕获.png)

![双口同时发帧、断点折返与合帧累加 WKC](../../../../img/ethercat/冗余/冗余图-1.1.3-双口发帧与合帧校验.png)

### 1.1.4 线缆冗余的切换时间与故障容忍度

官方给出的量化数字只有恢复时间小于 15 µs、最多影响一个通信周期，且它属于链路级恢复，不是主站切换时间。

| 口径 | 数值 | 含义与边界 | 依据 |
|---|---|---|---|
| 链路恢复时间 | 小于 15 µs | 断线后 ESC 封闭端口、折返帧并重新构成完整回路所需的时间 | ETG 官网《EtherCAT Technology》；倍福中文站 EtherCAT 总览 |
| 通信周期影响 | 最多一个通信周期 | 断线发生在某周期传输中时，该周期数据可能不完整，下一周期恢复 | ETG 官网《EtherCAT Technology》 |
| 故障容忍度 | 单处故障 | 多处中断时须恢复全部连接才能恢复正常通信，厂商未给出精确掉站范围 | KPA Cable Redundancy 产品页；IgH/EtherLab 官方手册 §4.5 |
| 与运动控制的关系 | 短周期运动控制仍可平稳运行 | ETG 官方表述 | ETG 官网《EtherCAT Technology》 |

小于 15 µs 是线缆冗余的链路级恢复时间，不能当作主站冗余的切换时间使用；主站热备的可查说法只到毫秒级（见 1.2.9）。中文工程语境用无扰切换（bumpless transfer）描述这类不产生扰动的切换；EtherCAT 官方不使用 bumpless 一词，官方口径就是最多影响一个通信周期。

标准以太网交换机能否串入冗余环、环网相比线型是否多一跳，未找到权威来源。唯一可引用的相近数字是倍福 CU2508 端口倍增器内部约 2→3 µs 的处理时间，属特定硬件，不能外推到通用环网。

（来源：DL/T 701-2012《火力发电厂热工自动化术语》“无扰切换”术语用例；《自动化学报》2020《切换系统的无扰切换控制及其在航空发动机中的应用》；倍福 CU2508 帮助页）

### 1.1.5 线缆冗余的配置方法

线缆冗余不是 EtherCAT 主站的必选能力，需要专门的功能包或授权；主站侧必须显式启用冗余并指定第二个网卡。

#### （1）CODESYS 与 XS Studio 的配置

CODESYS EtherCAT 主站参数中有 Redundancy 选项，官方英文帮助原文为：“Enabled when the bus is constructed in a ring topology and redundancy is to be supported. With this function, the EtherCAT network remains functional even in the case of a broken cable. When this function is enabled, the parameters have to be defined in the Redundancy EtherCAT NIC Settings area.” 启用后必须在 Redundancy EtherCAT NIC Settings（冗余 EtherCAT 网卡设置）区域里指定第二块网卡。

![配置线缆冗余](../../../../img/ethercat/冗余/配置线缆冗余.png)

XS Studio 是无锡信捷基于 CODESYS 平台的编程软件，信捷官网原文为“XSF 支持 Codesys 平台，可适配信捷 XSStudio 编程软件”。其 EtherCAT 主站参数体系与 CODESYS 官方帮助一致；信捷官方手册与帮助页中没有对应章节，因此这里只写到参数体系与 CODESYS 一致，不写成在 XS Studio 中勾选即可的操作结论。

（来源：CODESYS 官方帮助 EtherCAT 主站页；信捷 XSF5 产品页）

#### （2）TwinCAT 的配置

TwinCAT 3 的 Redundancy Mode 有 Off、Second Adapter、Adapter Reference 三种取值；第二个网卡必须接到从站侧指定的 Redundancy Port，否则冗余不生效。

（来源：TwinCAT 3 InfoSys《Redundancy Mode》）

#### （3）支持线缆冗余的主站

| 主站 | 冗余实现方式 |
|---|---|
| TwinCAT | cable redundancy 增补（TF6220） |
| KINGSTAR | Cable Redundancy Package |
| SOEM | nicdrv 的 redundant 选项或 ECT_RED_DOUBLE，两个网口同时收发 |
| IgH/EtherLab | EC_HAVE_REDUNDANCY 宏与 ecrt_master_link_state 接口，多条主站链路都发过程数据报；双故障不能处理 |

（来源：倍福 TwinCAT 3 冗余产品线；KINGSTAR 缆线冗余说明；SOEM 官方源码 nicdrv.c；IgH/EtherLab 官方手册 §4.5）

#### （4）线缆冗余的验证方法

验证分寄存器与报文两层。寄存器层读取 ESC DL Status（0x0110）确认环路开闭与端口通信状态，读取 Lost Link Counter（0x0310–0x0313）确认链路历史；该计数器需要把环路控制设为 Auto 或 Auto-Close 才计数。唯一可信的验收方式是在现场拔掉环内任意一段网线并保持一个周期以上，观察 WKC 是否仍满足、输出是否保持。

报文层验证使用 Wireshark 在冗余线一侧采集，过滤条件用 ecat（或 eth.type == 0x88a4），在报文详情中查看 EtherCAT 头部的 Working Counter 与过程数据。冗余模式下两个网口各发出一份初始内容相同的帧，只有处理方向上的帧携带从站数据，反方向的帧不被修改。断线后两份帧在断点处折返，主站把两帧的 Working Counter 相加后校验，因此验收时不能只看单帧的 WKC。需要注意的是，在主线一侧抓包时 Working Counter 与 PDO 恒为 0 属正常现象，不能据此判定冗余失效。

（来源：TwinCAT 3 InfoSys《Redundancy Mode》；acontis FAQ2008；TI ESC 寄存器表）

### 1.1.6 线缆冗余未覆盖的故障

线缆冗余的承诺是单处故障容忍，保护范围严格等于环内区段。接在分支线或耦合设备（coupler，例如 EK1122）后面的从站不在冗余回路内，该区段断线会使这些从站掉线。ETG 与 KPA 把节点失灵（node malfunctioning）列为可绕过的冗余事件，即节点整体不转发时帧可以从另一方向绕过；Beckhoff 则明确单个端子的干扰不被线缆冗余拦截。两处表述针对的对象不同，引用时需要分别保留。通信在多处同时中断时，厂商只承诺必须恢复全部连接才能恢复正常通信，未给出精确的掉站范围。

分布式时钟（DC，Distributed Clocks）与冗余组合需要满足专门条件：ETG.1500 6.1.6 覆盖该组合，倍福体系要求 CU2508 一类端口倍增器，启用冗余时该端口自动成为 DC ReferenceClock，启动时环必须闭合才能建立同步，且不支持外部 DC 同步。

线缆冗余是主站的可选特性，主站不支持该特性时，即使接成环也不会获得冗余能力。

冗余提升的是可用性（availability），功能安全降低的是危险失效概率（safety），两者目标不同，不能相互替代。Safety over EtherCAT（FSoE）按 IEC 61508 开发，经 TÜV Süd Rail 认证，标准化于 IEC 61784-3，可支持到 SIL 3，并以黑通道（Black Channel）方式在同一条通信介质上传输安全数据。线缆冗余与主站冗余都不能替代安全功能，安全认证也不承诺高可用性。

（来源：ETG 官网《EtherCAT Technology》1.7、1.8；KPA Cable Redundancy 产品页；Beckhoff InfoSys CX51x0 cable redundancy；倍福 CU2508 帮助页；ETG.1500）

### 1.1.7 线缆冗余与 Hot Connect 的区别

Hot Connect（基于 Configured Station Alias 的热插拔功能）与线缆冗余在 ETG.1500 中是两个不同编号的特性包：Hot Connect 为 6.3，Cable Redundancy 为 6.1。FP Cable Redundancy（6.1）之下专设有 6.1.5 Redundancy with Hot Connect，说明线缆冗余与 Hot Connect 的组合是规范覆盖的能力，并非厂商自行组合。

两者的“小于 15 µs”不是同一件事。Hot Connect 支持在运行中插拔预配置的从站网段，其小于 15 µs 指检测时间；线缆冗余基于环型接线与 ESC 环路控制，其小于 15 µs 指恢复时间。引用时必须分开。

（来源：ETG.1500《EtherCAT Master Classes》目录；acontis 特性包总览；ETG 官网；倍福 InfoSys Hot Connect 原理页）

## 1.2 主站冗余（双机热备）

线缆冗余解决的是线，主站冗余解决的是主站这台机器。ETG 只给出方向性表述，即可以实现 MainDevice redundancy with Hot Standby，没有专门的主站冗余规范编号。工程上可查证的实现路线有三条：控制器级热备、协议栈级热备、物理层主站切换器；另有一些没有公开依据的构想，单列于 1.2.8。

为便于阅读，下文把正在控制总线的主站称为工作主站，把待命的主站称为备用主站；不同产品分别使用 ACTIVE/INACTIVE、active/passive、主/备等叫法。切换时间指工作主站失效到备用主站重新控制总线之间的时间，这段时间里从站可能退出 OP（Operational，运行状态），需要单独验证。

### 1.2.1 主站冗余的必要性

线缆冗余叠加 Hot Connect 已经能覆盖从站网络上网线或从站设备的大部分单点失效，但主站自身没有冗余机制时，主站硬件故障、死机或断电会直接暴露为全网单点故障，影响整个 EtherCAT 系统的可用性。

主站冗余通过为系统增加一台可做故障切换（failover）的冗余主站来消除这一单点。正常情况下备用主站处于 INACTIVE（待命）状态，由处于 ACTIVE（工作）状态的主站管理和控制总线；备用主站已经连接在网络中，因此能在工作主站失效时接管并控制总线。主站冗余的组成如下图所示。

![主站冗余](../../../../img/ethercat/冗余/主站冗余.png)

### 1.2.2 ETG 的主站冗余表述与规范归属

ETG 在术语上已全面改用 MainDevice / SubDevice，英文引文保留新词；中文主站与从站是官方中文口径，正文继续使用中文。ETG 官网只承认可以实现 MainDevice redundancy with Hot Standby，给出可行性与概念，不给出统一的实现规范编号。

主站能力分档与特性包集中在 ETG.1500《EtherCAT Master Classes》。线缆冗余在主站侧是其中的可选 Feature Pack「FP Cable Redundancy」，其 6.1.6 为 Redundancy with DC。ETG.1510 的标题是 Profile for Master Diagnosis Interface（主站诊断接口行规），与冗余无关；ETG.1100 在 ETG 公开文档列表中不存在。

EAP 是 ETG.1005，即主站间周期性过程数据通信协议包，采用 Publisher/Subscriber 模型。它是主站间过程数据的发布订阅机制，不是主备心跳的标准通道，不能作为主备心跳的依据。

ETG.1500 把 EtherCAT 主站划分为两个等级：Class A Standard EtherCAT MainDevice 与 Class B Minimum EtherCAT MainDevice，等级越高强制功能越多；线缆冗余、Hot Connect 等属于该文档中的可选 Feature Pack，实现与否由主站厂商决定，这就是并非所有主站都支持线缆冗余的规范层原因。

（来源：ETG 官网《EtherCAT Technology》；ETG 官方文档总目录；ETG.1500；acontis《Features according to ETG.1500》；倍福 EAP 说明页）

### 1.2.3 各实现路线对比

主站冗余要解决的问题是：正在控制总线的那台主站停止工作后，怎样让产线继续运行。可查证的做法有三类。第一类是把两台完整的控制器组成一对，一台工作、一台待命，由控制器厂商的运行时软件负责监视和切换，称为控制器级热备。第二类是不换控制器，把冗余做进 EtherCAT 主站软件，让两台主站同时接在总线上，平时只有一台发帧，另一台待命，称为协议栈级热备。第三类是在两台主站与现场总线之间加一个外部切换开关，故障时把总线从一台主站改接到另一台，称为物理层切换。除此之外，公开论文里还有一条自研路线（D），以及一条没有公开依据的构想（E），一并列在表中。

三类路线都可以使用通用 EtherCAT 从站，只有路线 E 需要定制从站。各路线对比如下表。

| 路线 | 基本做法 | 切换时间 | 代价与限制 | 依据 |
|---|---|---|---|---|
| A1 控制器级：Beckhoff TF1100 | 两台控制器互相监视，一台工作、一台待命，需要时由备用控制器接管总线 | 厂商没有给出数字 | 成本中到高：需要两台控制器和冗余授权 | 厂商产品页 |
| A2 控制器级：CODESYS Redundancy SL | 两台 PLC 用 TCP/UDP 相连，active 控制 I/O，passive 同步数据并待命 | 厂商没有给出数字 | 成本中到高：需要两台同型号同版本 SoftPLC 和冗余授权 | 厂商商店与帮助 |
| B1 协议栈级：acontis（转发式） | 备机把收到的帧原样转发，自己不控制总线；主备之间用 EtherCAT 专用帧同步数据 | 厂商没有公开，取决于切换机制 | 成本较低：需要两台 PC 或控制器和功能包授权 | 厂商文档 |
| B2 协议栈级：KPA、中科时代（嗅探式） | 备机只听不发，按报文到达延迟判断主站是否正常，超时后接管发帧 | 厂商没有公开，取决于看门狗时间 | 成本较低；无需额外装置属厂商宣称 | 厂商文档 |
| C 物理层切换器：esd ECX-Master-Selector | 外部开关量信号触发，把现场总线从一台主站切到另一台 | 厂商没有公开 | 成本中等：需要专用切换硬件和外部故障信号 | ETG 产品目录与厂商 |
| D 自研双系统冗余热备 | 冗余控制模块用 2 选 1 模拟开关，切换两台主站模块的网口 | 论文只写到毫秒级 | 成本中等：需要自研硬件 | 论文 |
| E 双总线与双接口从站 | 两条独立总线，各由一台主站控制，从站做双接口 | 没有公开依据 | 成本极高：从站需定制，不在标准覆盖范围 | 无公开依据的构想（见 1.2.8） |

表中只有西电论文给出毫秒级的定性结论，其余厂商没有给出确切数字。流传较广的 10–50 ms、1–10 ms、50–200 ms 三组数字没有公开出处，只能视为量级估计；路线 E 的零切换时间没有依据。

### 1.2.4 路线 A：控制器级热备

路线 A 由控制器或控制软件厂商提供。它的思路是准备两台完整的控制器，一台运行控制程序并控制总线，另一台保持同步、随时准备接手。两台控制器之间持续交换状态和数据；工作的一台失效后，备用的一台接管 EtherCAT 总线，继续与从站通信。切换由厂商的运行时软件完成，公开文档没有给出切换时间。

#### （1）Beckhoff TF1100

TF1100 是倍福为 TwinCAT 3 提供的控制器冗余功能。两台控制器互相监视，一台工作、一台待命；工作的一台失效后，备用的一台接管 EtherCAT 现场总线，也就是接管与机器 I/O 的通信。该产品目前按需询价（on request）。TF1100 管的是控制器冗余；如果只想在 EtherCAT 线缆断开时继续运行，对应的是 TF6220（见 1.1.5）。

按 Beckhoff 的公开说明，TF1100 是纯软件方案。两台标准工业 PC 运行同一套 TwinCAT 3 PLC 程序，两台 PC 之间增加一条额外的高性能以太网连接用于同步；这条连接使用标准以太网，不需要专用硬件。任一时刻只有一台 PC 访问现场总线上的从站，但两台 PC 的控制程序同时运行。同步是故障时切换主 PC 而不丢失信息的前提。切换后由备用 PC 接管 EtherCAT 总线，人机界面（HMI）、制造执行系统（MES）等上层系统通过自动化设备规范（ADS）协议仍把冗余系统当作一台设备访问。该功能需要 TC1200 授权，运行在 Windows 10/11 x64 的工业 PC 上。

公开的产品页与新闻稿把这条连接称为同步连接，没有说明它是否以固定周期发送心跳报文，也没有给出报文格式、发送周期和切换判定阈值；这条连接是两台 PC 直连还是经过交换机，公开资料同样没有说明。

倍福 TwinCAT 3 有三条容易混淆的冗余产品线，区别如下表：

| 产品 | 层次 | 用途 |
|---|---|---|
| TF6220 TwinCAT 3 EtherCAT Redundancy | EtherCAT 线缆冗余 | 从最后一个从站增加一根网线回主站，断线时电报可经另一条连接继续发送 |
| TF6230 TwinCAT 3 Parallel Redundancy Protocol（PRP） | 网络层冗余 | 按 IEC 62439-3 为上层系统提供透明网络连接，用于制造执行系统（MES）与系统间的横向通信 |
| TF1100 TwinCAT 3 Controller Redundancy | 控制器双机热备 | 两台控制器互相监视，必要时接管 EtherCAT 现场总线 |

三条产品线中，TF6230 属于网络层冗余，与 EtherCAT 环网冗余不是同一件事；TF6220 才是线缆冗余。

（来源：Beckhoff TF1100 产品页；Beckhoff 新闻稿《Software-based solution protects plant uptime through redundant control operation》，2022-08-23；Beckhoff《TwinCAT 3 Redundancy》产品线页）

#### （2）CODESYS Redundancy SL

CODESYS Redundancy SL（Store 编号 2302000040）是 CODESYS 的控制器冗余授权。两台 PLC 用 TCP/UDP 连接：active 那台运行控制程序、控制 I/O，passive 那台同步 active 的数据、随时准备接手；备用 PLC 也会读取它所连接的现场总线输入。active 失效后，passive 转为 active 并接管现场总线 I/O。完整配置步骤见 1.4。

两台 PLC 之间的冗余链路走普通以太网，默认使用 TCP 或 UDP，配置端口为 1205，后面还有 1206 至 1208，分别用于已注册区域检查、Web 可视化和非周期数据。两台 PLC 各自的 EtherCAT 网口接到同一条现场总线；如果同时做线缆冗余，每台 PLC 要在 Fieldbus Settings 里填写主端口与冗余端口两个 MAC，共 4 个字段。active 是否失效由冗余链路的超时参数判定。

另有 CODESYS Connectivity Redundancy SL（Store 货号 2302000045），只解锁 Modbus TCP Client 与 OPC UA Server 的冗余通信，与 EtherCAT 无关，不能当成 EtherCAT 冗余的许可。

（来源：CODESYS Store Redundancy SL 页、Connectivity Redundancy SL 页；CODESYS 官方帮助《CODESYS Redundancy Configuration》）

#### （3）接线

常见的 CODESYS 接法是两台 PLC 各用两个网口分别接交换机 A 与交换机 B，并另设 ENET0 作为主站间同步链路。主站冗余的接线如下图所示。这一接线细节未找到官方依据，只能作为待厂商文档确认的常见做法，不作为官方口径引用。

![CODESYS 主站冗余](../../../../img/ethercat/冗余/CODESYS主站冗余.png)

如果既要实现主站冗余、又要实现线缆冗余，常见接法是两台交换机，如下图所示：

![CODESYS 主站冗余和线缆冗余](../../../../img/ethercat/冗余/CODESYS主站冗余和线缆冗余.png)

| PLC 端口 | PLC 1 连接到 | PLC 2 连接到 | 说明 |
|---|---|---|---|
| ECAT0 | 交换机 A | 交换机 A | 主通信路径 |
| ENET1_OR_ECAT1 | 交换机 B | 交换机 B | 冗余通信路径 |
| ENET0 | PLC 2 的 ENET0 | PLC 1 的 ENET0 | 主站间同步链路 |

从站连接形成环网：交换机 A 接从站 1 的 IN，从站 1 的 OUT 接从站 2 的 IN，从站 2 的 OUT 接从站 3 的 IN，从站 3 的 OUT 接交换机 B。这样从站 1 到从站 3 构成一条链路，两端分别接入交换机 A 和 B，形成物理环网；正常时数据从 ECAT0 出发，经交换机 A 遍历从站，再经交换机 B 回到 ENET1_OR_ECAT1；任一网段故障时主站可自动切换路径。以上接线与结论均未找到可核对的官方原文，待厂商文档确认。

关于交换机，有资料称交换机可用于 EtherCAT 网络，前提是不干扰实时通信，建议仅使用支持 EtherCAT 的交换机或使用 EoE；不支持 EtherCAT 的标准以太网交换机会带来与 EtherCAT 不兼容的延迟。这段表述未找到可核对的官方原文，只作为待确认说法记录，不作为结论。

#### （4）验证方法

验证方法是先让从站进入 OP（Operational，运行状态），再断电或重启 ACTIVE 控制器，记录从站是否退出 OP、WKC 是否满足、输出是否保持。该路线厂商文档既不给切换时间，也不承诺保持从站 OP。

### 1.2.5 路线 B：主站协议栈级热备

路线 B 不更换控制器，而是把冗余做进 EtherCAT 主站软件。两台主站都接在总线上，平时只有一台向总线发帧，另一台不控制总线；发帧的那台停止工作后，另一台开始发帧。

这条路线有一个共同前提：同一时刻总线上只能有一台主站发帧。两台主站同时发帧会互相冲突，所以必须用某种办法保证只有一台在发。常见做法有两种：一种由主站软件决定谁发帧，只有 ACTIVE 主站写总线，备机用看门狗计时；另一种用物理层 2 选 1 开关（见 1.2.6）。

#### （1）acontis EC-Master MainDevice Redundancy：转发式

acontis 的方案属于转发式。两台主站各自是一套完整的主站系统，都接在总线上，分别处于 ACTIVE 和 INACTIVE Backup 状态。正常运行时，备机只把收到的帧原样转发出去，自己不产生控制报文；主备之间用只在两台主站之间处理的 EtherCAT 专用帧交换同步数据，这些帧只由主站处理，从站不处理，也可以用 EoE（Ethernet over EtherCAT）互联。备机一直连接在总线上，ACTIVE 失效后可以接管发帧，不需要重新接线。该方案可以与线缆冗余组合使用。

（来源：acontis Cable Redundancy 特性包页；acontis EC-Master V3.0 页；acontis 特性包总览）

#### （2）KPA Master Redundancy：嗅探式

KPA 的方案属于嗅探式。备机只接收总线上的帧，不发送自己的报文，所以平时不会与 ACTIVE 冲突。它记录每份报文实际到达的时间，并与预期时间比较。报文迟到超过设定程度，看门狗计时器启动；备机按切换协议（failover）向 ACTIVE 发出释放总线的请求，然后开始发帧。看门狗可以理解为一个超时计时器：报文按时到达就重新计时，超时没有到达就判定主站异常。多台备机时，各台把看门狗时间设成不同值，避免同时接管。

（来源：KPA Master Redundancy 产品页）

#### （3）中科时代：嗅探式

中科时代的方案也属于嗅探式。按厂商说明，主机（Primary）完全控制总线，负责生成 EtherCAT 帧、检查从站状态和更新过程映射；备机（Secondary）接收总线上的帧，获取过程数据、从站状态、端口状态和统计数据，并按与主机相同的方式建立配置。每个周期，备机调整自己的循环时间，与主机保持同步。备机连续检查总线上是否有帧，收不到帧就切换到主模式，向总线发帧。厂商称不需要专用控制装置、额外信号线或手动操作，这些属于厂商宣称。

（来源：中科时代主站冗余解决方案帮助页）

转发式与嗅探式的故障切换过程如下图所示。

![协议栈级热备的故障切换时序](../../../../img/ethercat/冗余/冗余图-1.2.5-协议栈级热备切换时序.png)

<details>
<summary>结构图源码</summary>

```mermaid
sequenceDiagram
    participant A as ACTIVE 主站
    participant B as 备用主站（嗅探式或转发式）
    participant S as 从站网络
    A->>S: 周期发帧，正常控制
    B->>S: 仅嗅探或仅转发，不发自己的报文
    A->>B: 同步数据（只在主站间处理的 EtherCAT 专用帧，或 EoE）
    Note over A,S: 故障发生，ACTIVE 停止发帧
    S-->>B: 报文缺失或延迟
    Note over B: 看门狗超时（多备机用不同时间避免碰撞）
    B->>A: 启动 failover 协议，请求释放总线
    B->>S: 切换为主模式，开始发帧
    Note over B,S: 从站是否仍在 OP 必须实测；通常需要重新同步 DC 并把从站重新带回 OP
```

</details>

#### （4）与线缆冗余组合时的拓扑

主站冗余可以与线缆冗余组合。组合时 ACTIVE 主站直连 EtherCAT 网络的一段，另一段经 INACTIVE 备用主站间接连接，备用主站在正常运行时充当在线帧转发器，另一段网络的帧从它穿过再回来。原文为：“Cable Redundancy can be combined with MainDevice Redundancy. The ACTIVE MainDevice communicates directly to one segment of the EtherCAT network and indirectly to the other segment of the EtherCAT network through the INACTIVE Backup MainDevice.”

这一形态与 1.2.8（4）的备机接在链尾的构想在外部形态上相近，机制不同：厂商实现里备机是在线转发器，帧穿过去再回来，不是断线后两台主站各自控制一条子链。组合后的拓扑如下图所示。

![主站冗余与线缆冗余组合时的拓扑](../../../../img/ethercat/冗余/冗余图-1.2.5-与线缆冗余组合拓扑.png)

<details>
<summary>结构图源码</summary>

```mermaid
flowchart LR
    A[ACTIVE 主站] -->|直连| S1[段 1]
    A -->|经 INACTIVE 备机转发| B[INACTIVE 备用主站]
    B --> S2[段 2]
```

</details>

（来源：acontis 特性包总览）

### 1.2.6 路线 C：物理层主站切换器（esd ECX-Master-Selector）

路线 C 不改主站软件，也不要求两台主站同时接在同一条总线上，而是在两台主站与现场总线之间加一台切换器。以 esd ECX-Master-Selector 为例：它是一台 LAN 选择开关，接在两台主站和现场总线之间，作用是选择由哪台主站与总线通信；它切换的这条现场总线本身可以带线缆冗余。该产品被 ETG 官方产品目录收录在 Components > Switches 下。

切换由外部开关量输入触发：输入经光耦隔离，阈值为 11~32 VDC；信号有效时，它把总线从一台主站改接到另一台。它只做 LAN 选择，不判断哪台主站失效；故障信号要由外部提供，例如上位机或看门狗继电器。切换时间厂商没有公开。它可装在 DIN 导轨上，以太网物理层符合 IEEE 802.3。

（来源：ETG 官方产品目录 esd ECX-Master-Selector 条目）

### 1.2.7 自研双机热备方案的工程实例

胡鑫明, 蒋大海, 任艳兵, 等. 双系统冗余热备 EtherCAT 主站的设计与实验[J]. 计算机技术与发展, 2024, 34(04): 1-6. DOI: 10.3969/j.issn.1673-629X.2024.04.001

该文原刊关键词把 SOEM 误写成 SOME，引用时按 SOEM 书写；作者名按原刊更正。

#### （1）总体结构

方案由 2 台主站模块（A 与 B）和 1 台冗余控制模块组成。A 与 B 互为备用，分别作为主站设备的 A 系统和 B 系统运行；冗余控制模块负责监视主站模块并仲裁其激活或备用状态；它提供 2 组 2 选 1 网口切换组件，S 侧网口接 EtherCAT 从站组成环网，M 侧接主站 A/B 的 EtherCAT 网口；主站模块既可以作为双系统主站的一部分，也可以独立作为单系统主站工作。

![主站系统硬件设计](../../../../img/ethercat/冗余/主站系统硬件设计.png)

#### （2）切换组件

内部主要由模拟开关芯片组成，芯片选用沁恒微电子的 CH440G：高带宽、低导通电阻，可支持 3.3 V 或更低电压，包含 4 路可同步切换的 2:1 低阻宽带双向模拟开关。EtherCAT 使用 100BASE-TX 以太网物理层，100BASE-TX 实际使用 TD+、TD−、RD+、RD− 共 4 根信号线，因此每组网口切换组件用 1 片 CH440G 即可完成该网口的接口选择。

引脚语义是：EN# 管脚控制统一使能，IN 管脚控制统一切换；EN# 为高电平时 D 端与 S 端完全断开，EN# 为低电平时由 IN 决定，IN 为低则 D 端接 S1 侧，反之接 S2 侧。在冗余控制模块内部，CH440G 的公共端（D 端）接 S 侧 RJ45 网口，2 组选择端分别接两个 M 侧 RJ45 网口。

![CH440G 原理](../../../../img/ethercat/冗余/CH440G原理.png)

![连接控制表](../../../../img/ethercat/冗余/连接控制表.png)

控制方式上，微控制器用 2 路数字量电平输出信号 DO1、DO2 同步控制所有网口切换组件的 CH440G。DO1 作使能信号控制 EN# 管脚电平，DO2 作选择信号控制所有 IN 管脚电平；此外还实现了冗余控制模块对外的 DI/DO 信号，用于捕获外部信号与对外发送本机信号。

![冗余控制模块硬件结构](../../../../img/ethercat/冗余/冗余控制模块硬件结构.png)

#### （3）主站模块软件设计

在单系统软件基础上，主站模块主要增加五项功能：运行状态分为激活与备用，并能在运行过程中切换；激活状态下执行控制逻辑并收发 EtherCAT 报文驱动从站工作，备用状态则不执行；搭建 Modbus-RTU Slave，与冗余控制模块通信，接收激活或备用指令；在内存中创建双系统同步数据区，需要同步的重要数据均分配到此区域；基于 UDP 实现主站模块重要运行数据的同步。

选型细节是：主站模块采用龙芯 2K1000LA，操作系统为 SylixOS / RT-Thread，协议栈为 SOEM 加 libmodbus；主站模块的网口 1、网口 2 作 EtherCAT 接口，网口 R（WX1860AL4 千兆控制器经 PCIe 扩展）用 UDP 同步重要运行数据；冗余控制模块用 STM32F103VC，与主站模块之间通过 EIA-485（即 RS-485）上的 Modbus-RTU 通信，冗余控制模块为 Master、主站模块为 Slave，完成状态监视与激活或备用仲裁。

![主站模块软件框图](../../../../img/ethercat/冗余/主站模块软件框图.png)

主站模块操作系统启动完成后，依次执行 SOEM、Modbus-RTU Slave 及 UDP 传输初始化，创建主备系统数据同步任务、主备系统仲裁任务和用户应用任务。各任务创建成功后并发运行，每个控制周期重复三步：更新状态任务自检并更新 Modbus 数据，报告设备状态并获得激活或备用指令；应用任务读取系统状态，若为激活系统则执行逻辑并向备用系统发送同步数据，否则不执行；数据同步任务通过 UDP 套接字接收数据并读取本模块系统状态，若为备用状态则解析并更新同步数据，否则不处理。

![主站模块任务流程](../../../../img/ethercat/冗余/主站模块任务流程.png)

#### （4）冗余控制模块软件设计

冗余控制模块搭建 Modbus-RTU Master，与主站模块通信，监视其运行状态并控制激活或备用状态；通过控制 2 路 GPIO 电平信号控制模拟开关工作状态，进而控制网络接口的选择。

![冗余控制模块软件框图](../../../../img/ethercat/冗余/冗余控制模块软件框图.png)

开机保护设计是：软件配置 GPIO 阶段先把模拟开关的 EN# 置高，使 S 侧与所有 M 侧网口断开，保证所有主站模块在确定主备状态之前都无法控制网络。

仲裁流程是：冗余控制模块操作系统启动完成后，依次执行 GPIO 配置和 Modbus-RTU 主站初始化，再创建主备系统仲裁任务。仲裁任务通过 Modbus-RTU 监视主站模块状态，依次读取主站模块 A 和 B 的状态，把监测到的第 1 个就绪状态的主站模块设为激活：先控制其网口与从站连接，再向该主站模块发送激活指令。运行过程中若处于激活状态的主站模块发生故障，则断开从站与主站的网络连接，重新仲裁；系统切换时，冗余控制模块先控制备用主站模块网口与从站连接，再向备用系统发送激活指令。

![仲裁任务流程](../../../../img/ethercat/冗余/仲裁任务流程.png)

![冗余控制模块的仲裁与切换时序](../../../../img/ethercat/冗余/冗余图-1.2.7-仲裁与切换时序.png)

<details>
<summary>结构图源码</summary>

```mermaid
sequenceDiagram
    participant R as 冗余控制模块
    participant A as 主站模块 A
    participant B as 主站模块 B
    participant S as S 侧从站环网
    Note over R: 启动阶段先把 EN# 置高，S 侧与所有 M 侧断开
    R->>A: Modbus-RTU 读状态
    R->>B: Modbus-RTU 读状态
    Note over R: 把第 1 个就绪的主站模块定为激活
    R->>S: DO1/DO2 控制 CH440G，先接通该模块网口与从站
    R->>A: 再发送激活指令
    Note over A,S: ACTIVE 主站周期收发，驱动从站运行
    Note over A: 激活主站故障
    R->>S: 断开从站与主站的网络连接
    Note over R: 重新仲裁主备状态
    R->>S: 先接通备用模块网口与从站
    R->>B: 再发送激活指令
```

</details>

结果与口径：实验 PDO 周期 50 ms，论文结论是毫秒级完成切换；论文没有给出确切的毫秒数，不能写成某个具体值。

### 1.2.8 无公开依据的设计构想

以下方案在标准、商用产品和论文中都未找到依据，只作为讨论用构想保留，并指出不成立之处。

#### （1）双总线与双接口从站

构想是系统建立两条完全独立的 EtherCAT 网络（Bus A 与 Bus B），Master A 独占 Bus A、Master B 独占 Bus B；从站模块支持双 EtherCAT 接口（双 PHY 或双 ESC 芯片），内部由硬件或固件做冗余选择。

核查结果是未找到标准、商用产品或论文依据。EtherCAT 从站的标准形态是一个 ESC 加 2~3 个端口，端口用于菊花链与环回，并不构成两条独立总线各由一台主站控制的形态。构想中标称的零切换时间、完全无缝没有任何依据；若确需此类架构，须自行承担从站定制与验证成本，且不在 EtherCAT 标准覆盖范围内。

（来源：ETG 官方产品目录从站控制器条目）

#### （2）备用主站以相同网卡地址接管

构想是主站故障后，备用主站启动协议栈、以相同网卡地址发帧，并把所有从站强制带回 OP 状态。这一机制不成立：EtherCAT 帧以 EtherType 0x88A4 识别，SOEM 官方源码注释的原话是“EtherCAT does not care about MAC addressing”，EtherCAT 不依赖 MAC 寻址，冒用主站网卡地址既无必要也无作用。

同样不能成立的断言是切换后能保持所有从站处于 OP。从站会自主退出 OP：AL Status（应用层状态字）0x001A 表示同步错误，0x001B 表示 SM（SyncManager）看门狗，0x002C 表示致命 SYNC 错误，PDO 看门狗超时还会进入安全状态。能否保持 OP 取决于看门狗与切换机制，通常需要重新同步 DC 并把从站重新带回 OP，必须实测验证。

（来源：SOEM 官方源码 nicdrv.c；ETG.2200；ETG 官方诊断材料《EtherCAT Diagnosis for Users》；ETG.1500 6.1.6）

#### （3）主备之间专用高速同步链路与 EAP 心跳

构想是主备之间用光纤或 1 Gbps 独立以太网相连，并运行 EAP 心跳做同步。至少这不是主流做法。acontis 的备机是在线帧转发器，主备之间用只在两台主站间处理的 EtherCAT 专用帧交换同步数据，也可用 EoE；KPA 与中科时代则完全不加专线，靠总线嗅探。EAP（ETG.1005）是主站间过程数据的 Publisher/Subscriber 协议包，不是主备心跳的标准通道。

#### （4）备机接在链尾、断线后各自控制一条子链

构想是备机接在链尾，主站 A 与主站 B 之间用直连专网做心跳与内存同步；故障后主站 B 接管，断线时网络裂变为两条独立子链，由两台主站分别控制前半段与后半段。

![构想：备机接在链尾的正常状态](../../../../img/ethercat/冗余/冗余图-1.2.8-备机挂链尾正常状态.png)

![构想：故障接管](../../../../img/ethercat/冗余/冗余图-1.2.8-备机挂链尾故障接管.png)

![构想：断线后裂变为两条子链](../../../../img/ethercat/冗余/冗余图-1.2.8-断线裂变两条子链.png)

这一构想不成立的原因有两点。其一，备机用直连专线做高频心跳不是主流做法，理由见本节第（3）条。其二，EtherCAT 同一时刻只允许一台 ACTIVE 主站发帧，断线后网络裂变为两条独立子链、由两台主站分别控制前半段与后半段未找到依据；该场景要靠主站间镜像同步才能拼出完整过程映像，构想中 100 µs ~ 1 ms 的同步量级同样没有公开出处，属量级估计。构想中断言没有任何一个从站会掉线、上层控制逻辑完全不受影响，缺乏实测与文档支撑。

### 1.2.9 切换时间与成本数据的可信度

可查的官方量化只有线缆冗余小于 15 µs 这一条，而且它是链路级恢复时间；主站冗余的可查说法只到毫秒级；其余数字要么是无出处的量级估计，要么是厂商的立即或无延迟措辞。切换时间必须实测。

| 数字 | 出处与性质 | 能否用于主站冗余选型 |
|---|---|---|
| 小于 15 µs，最多影响一个通信周期 | ETG 官网《EtherCAT Technology》，线缆冗余与链路级恢复时间 | 不能。它不含主站接管、看门狗判定与应用状态恢复的时间 |
| 毫秒级 | 西电论文（实验 PDO 周期 50 ms），未给确切值 | 可作为自研路线的一个量级参考，不能写成具体毫秒数 |
| 10–50 ms、1–10 ms、50–200 ms | 未找到公开出处 | 只能标为量级估计，不得作为选型依据 |
| 立即、无延迟 | 多家厂商文档的措辞，不给毫秒数 | 只能说明厂商不承诺数字，不能当作零时延 |
| CU2508 端口倍增器内部约 2→3 µs | 倍福文档，特定硬件 | 只适用于该硬件，不可外推为通用环网开销 |

实际切换时间取决于心跳与看门狗设定（含备机可随机化的看门狗时间）、切换机制（软件仲裁还是物理开关），以及从站状态能否顺利恢复（DC 重新同步、从站重新回到 OP）。从站是否需要重新回到 OP 应列为验收项，不能假设它一定能被保持。

切换时的数据连续性要求是：备主站发出的第一帧 PDO 数据必须与主主站最后一帧的数据平滑衔接，防止电机位置或速度突变跳闸。厂商公开文档既不给平滑度指标，也不给容许的 PDO 偏差，因此该要求只能作为工程要求，在实测大纲中自定义判据。它适用于 1.2.3 表中 A1、A2、B1、B2、C、D 各路线，并非自研路线独有。状态恢复时长与数据连续性是两个不同的验收项，须分别定义判据、分别留下实测记录。

关于成本：表中的中、中～高、高、极高是结构性定性判断，判断依据是是否需要第二台控制器、冗余授权、专用切换硬件、定制从站，未找到公开报价口径；实际成本须按项目询价。少数厂商在官方商店公开单点授权价，例如 CODESYS Redundancy SL（Store 货号 2302000040）标价 €110.00 不含税（Plus VAT），多数方案（控制器冗余授权、第三方功能包授权、专用切换硬件）未公开报价。

（来源：ETG 官网《EtherCAT Technology》；西电论文；KPA、acontis、Beckhoff 产品页；CODESYS Store《CODESYS Redundancy SL》）

## 1.3 冗余切换的触发场景与结果

两类冗余的触发面完全不同。线缆冗余判断的是哪一段线路断开，由从站 ESC 在链路层识别并折返，主站侧只是协议栈里的一个软件附加组件；主站冗余判断的是主站是否仍然可用，判据全在主站侧（看门狗计时器、心跳消息、报文到达延迟）。两者针对不同的单点，触发机制、判据与可查证据不能互相挪用。

线缆冗余的触发由从站端口状态决定，恢复时间有量化口径；主站冗余普遍只给可以接管这类措辞，切换时间必须实测。

### 1.3.1 线缆冗余的切换触发场景

厂商明确列出的 redundancy case 只有电缆断裂（cable break）与节点失灵（node malfunctioning）两类。Beckhoff 另把断线或网线被拔出并列写出，ETG 点名拖链（drag chain）区段是高风险的布线场景。连接器松动、节点掉电本身并未被上述厂商逐字列举，只可能被断线与节点故障的表述近似覆盖。

ETG 的表述是：一根电缆断裂或一个节点失灵，不应意味着某个网段不再可访问、或整个网络失效；同节又写，这类冗余事件由主站协议栈中的软件附加组件识别。KPA 的表述是：发生电缆断裂或节点故障时仍能维持通信。Beckhoff 的表述是：因导线断裂或网线被拔出导致的 EtherCAT 通信中断可以避免。ETG 对拖链场景的表述是：拖链一类易损网络部件可以走分接线，即使电缆断裂，机器其余部分仍继续运行。

（来源：ETG 官网《EtherCAT Technology》1.7；KPA Cable Redundancy 产品页；Beckhoff InfoSys CX51x0 cable redundancy）

### 1.3.2 线缆冗余的切换判据

判据是从站端口的物理链路状态，由从站 ESC 在链路层自动识别与处理；主站侧只是协议栈里的软件附加组件识别 redundancy case，不是主站的超时判断。

ETG 的表述是：从站的链路检测自动识别并解决冗余事件，恢复时间小于 15 µs，因此最多只打断一个通信周期；节点本身无需改造，甚至并不知道自己运行在冗余网络中。

ESC 侧可查可配的三条依据是：DL Control 0x0100–0x0103，每端口 2 bit，00 为 auto、01 为 auto-close 或 manual open、10 为 always open、11 为 always closed，bits 8–9 对应 port 0；DL Status 0x0110–0x0111，可读端口物理链路、环路开闭与端口通信是否建立；Lost Link Counter 0x0310–0x0313，仅在 auto 或 auto-close 档计数。

（来源：ETG 官网《EtherCAT Technology》1.7；TI ESC 寄存器表）

### 1.3.3 线缆冗余的切换结果

切换结果是三条：恢复时间小于 15 µs、最多影响一个通信周期、单故障容忍。ETG 的表述是：恢复时间小于 15 µs，最多打断一个通信周期。KPA 的表述是：单故障容忍，即电缆只有一处中断时，与从站的正常通信继续。第二个故障的口径只到多处中断时必须恢复全部连接才能恢复正常通信，厂商未给出精确的掉站范围。通信恢复后，原有通信方向也随之恢复，该表述仅见于 KPA 产品页。对运动控制的影响，ETG 的表述是即使周期很短的运动控制应用，电缆断裂时也能继续平稳工作。

从站侧告警方面，从站在侦测到链路异常时可能触发警报或错误讯息，实际反应方式依从站制造商而定；若该问题持续超过 5 ms，断线后方的其他从站可能触发警报。

（来源：ETG 官网《EtherCAT Technology》1.7；KPA Cable Redundancy 产品页；KINGSTAR 缆线冗余帮助）

### 1.3.4 线缆冗余未承诺覆盖的故障

节点失灵有两处厂商表述，二者针对的对象不同：ETG 把 node malfunctioning 列为可绕过的 redundancy case；Beckhoff 明确单个端子的干扰不被线缆冗余拦截。前者指节点整体不转发时可以被绕过，后者指端子自身功能故障不在覆盖范围内。

分支与耦合器后面的从站不在冗余回路内。连接在耦合器或集线器（例如 EK1122）后面的从站不在冗余回路中，冗余在耦合器后方的硬件无作用；该区段电缆断线时，断线后方的从站装置将处于离线状态。

（来源：ETG 官网《EtherCAT Technology》1.7；Beckhoff InfoSys CX51x0 cable redundancy；KINGSTAR 缆线冗余帮助）

### 1.3.5 各厂商主站冗余的触发判据

厂商普遍不公开 CPU 崩溃、断电、OS 故障、应用停止这类逐条场景清单，能写清楚的是各自的判据机制，其中 KPA 的报文到达延迟判据表述最具体。各家都只描述判据和可以接管这类表述，工程上只能把判据写成可验证的机制（超时阈值、看门狗时长），不能写成场景枚举。

| 方案 | 触发场景 | 判据 | 来源 |
|---|---|---|---|
| acontis EC-Master | 未逐条列场景，只写 ACTIVE 主站失效 | ACTIVE 与 INACTIVE 角色切换 | acontis 官方文档 |
| KPA Master Redundancy | 从站报文到达延迟 | 报文到达延迟超时，启动看门狗计时器 | KPA Master Redundancy 产品页 |
| Beckhoff TF1100 | 未给场景清单 | 两台控制器互相监视，必要时接管 EtherCAT 现场总线 | Beckhoff TF1100 产品页 |
| CODESYS Redundancy | standby 在配置时间内收不到 active 的消息（反向同理） | 冗余链路消息超时（Timeout 与 Synchronisation timeout） | CODESYS 帮助《Redundancy Configuration》 |
| 中科时代（厂商宣称） | 未给场景清单 | 备机感知总线帧，收不到帧则切主模式，无需专用装置 | 中科时代官方帮助 |

acontis EC-Master 的表述是：ACTIVE 主站失效时，INACTIVE 备机可以接管并成为 ACTIVE；由于备机全程连着网络，failover 时取得 ACTIVE 状态后即可控制总线。手册可查的错误码包括 EC_E_REDLINEBREAK 与 EC_E_MASTER_RED_STATE_INACTIVE。

KPA 的表述是：备机以影子代理身份接在总线上，原样嗅探经过的数据电报；同时计算每份电报的到达时间，跟踪预期到达时间与实际到达时间之间的偏差；一旦电报延迟，看门狗计时器启动。同页称可无缝地从控制系统故障中恢复。

Beckhoff TF1100 的表述是：两台控制器互相监视，必要时甚至可以接管 EtherCAT 现场总线，也就是接管与机器 I/O 的通信；页面没有给出触发场景清单。

CODESYS 的情况是 standby 在配置时间内收不到 active 的消息，则切换为 standalone 并接管现场总线 I/O；反之 active 收不到 standby 的消息也会转 standalone。可配参数为 Timeout (ms)（配置文件键 StandbyWaitTime）与 Synchronisation timeout (ms)（SyncWaitTime）。

中科时代宣称备机可感知总线帧、收不到帧即切换主模式、且无需专用装置；只有厂商宣称，没有第三方或规范依据。

（来源：acontis《EC-Master Class B》API 手册；KPA Master Redundancy 产品页；Beckhoff TF1100 产品页；CODESYS 帮助《Redundancy Configuration》；中科时代官方帮助）

### 1.3.6 主站冗余的切换结果

备机接管发帧有厂商表述。KPA 的表述是：主站内部开关被触发，此时备机可以写总线；备机准备的新电报被写入总线，其中向 active 主站发出释放总线的请求，因为它可能仍在线、只是内部出了问题。acontis 的表述是 failover 拿到 ACTIVE 后即可控制总线。

从站是否退出 OP 没有厂商逐字结论，可用的机制依据是看门狗。Beckhoff InfoSys EL6090 的表述是：ESC 内置两个看门狗，Sync Manager 看门狗与 PDI（Process Data Interface，过程数据接口）看门狗默认均为 100 ms；超时后把输出切换到可预置状态。ETG 官方诊断材料把 AL Status 0x001A、0x001B、0x002C 列为从站自主从 OP 回退的典型运行期错误。

DC 是否需要重新同步未找到说明；只能补充一条边界：acontis 的 Junction Redundancy with Distributed Clocks 是支线局部环，不可与主站切换混用。过程数据输出在切换期间如何处理没有厂商明文规定，可引的机制是从站 SM 与 PDI 看门狗默认各 100 ms，超时后输出进入可预置状态；KPA 侧另有 master watchdog 的 default value 与 last value 语义，但该说法来自厂商宣传页，非权威。数据连续性的量化口径未找到，厂商只有 seamlessly 这类措辞。

多备机竞争时，KPA 的表述是：启用多个冗余主站时，各主站的看门狗时间配置成不同值；也可强制为每个主站随机生成看门狗时间，从而避免两台或更多备机同时尝试启动 failover 协议的冲突。

（来源：KPA Master Redundancy 产品页；acontis 官方文档；Beckhoff InfoSys EL6090；ETG《EtherCAT Diagnosis for Users》）

### 1.3.7 主站切换时间数据的出处

有具体数字的只有 ETG 的小于 15 µs，它属于线缆冗余的链路级恢复时间，不能挪用到主站切换。只有措辞没有数字的有 acontis、KPA、Beckhoff TF1100；中科时代宣称立即或无延迟，属厂商宣称，不作设计依据。因此主站冗余方案里写切换时间必须写实测值，并把从站是否需要重新回到 OP 列为验收项，确认方法见 1.3.8。

### 1.3.8 切换事件的确认方法

确认是否发生过切换，线缆冗余侧用寄存器、抓包与状态页三类手段，主站冗余侧依赖厂商诊断工具与规范化的主站诊断接口。

寄存器方面，读取 Lost Link Counter 0x0310–0x0313（仅在 auto 或 auto-close 档计数）与 ESC DL Status 0x0110（环路开闭与端口通信状态）。

抓包方面，acontis 官方 FAQ2008 的记录是：使用线缆冗余时从主线抓包，观测到 Working Counter 与 PDO 的值恒为 0；必须从冗余线一侧抓包才能检查真实的 WC 与 PDO。即主线抓到 WC 与 PDO 恒为 0 是正常现象，不是故障；抓包方法与判据同 1.1.5（4）。

主站冗余侧，acontis 的 ecatBadConnectionsDetect() 会分析 ESC error counters、Invalid Frame Counter、RX Error Counter、Lost Link Counter（厂商只给名称、未给地址），另有 EC_T_RED_CHANGE_DESC 通知结构用于主站状态变化上报；规范侧有 ETG.1510《Profile for Master Diagnosis Interface》。厂商工具只给名称：KPA EtherCAT Studio 的 EtherCAT Diagnostics，acontis 的 EC-Inspector 与 EC-Lyser。

CODESYS 环境用 Redundancy State 页、Log 页与 RDCY 库函数确认，具体操作见 1.4.9。

（来源：TI ESC 寄存器表；acontis FAQ2008；acontis《EC-Master Class B》API 手册；ETG 官方诊断材料；KPA、acontis 官方产品页）

## 1.4 CODESYS 环境的 EtherCAT 冗余配置

CODESYS 侧的冗余分两层：EtherCAT 线缆冗余在主站参数里的 Redundancy 选项中配置，解决链路单点；CODESYS 控制器冗余由 Redundancy Configuration 对象配置，两台 PLC 组成 active 与 standby，解决控制器单点。官方配置界面为两台 PLC 各提供主端口与冗余端口字段，属于界面与字段级依据支持的组合，但没有官方明文直述两者可并用。

控制器冗余的功能由运行时组件 CmpRedundancy 与 CmpRedundancyConnectionIP、Redundancy Configuration 对象，以及 Redundancy 与 VisuRedundancy 两个库共同提供。配置前需先确认三条限制：带分布式时钟（DC）的 EtherCAT 伺服驱动器不支持，与 SoftMotion 不能组合，只有一个任务被同步；完整限制见 1.4.6。

CODESYS 中文帮助是机器翻译，正文一律采用中文（英文原名）并列。以下三处译名与实际含义不一致：

| 中文帮助里的写法 | 实际含义（英文原名） |
|---|---|
| “将军” | General（设备编辑器的通用选项卡） |
| “写作” | Write（把冗余设置写入 PLC 的按钮） |
| “从从站” | SubDevice / slave（从站） |

### 1.4.1 方案组成与三类冗余的区分

控制器冗余系统由以下部分组成：

| 组成 | 作用 |
|---|---|
| 两台 SoftPLC | 同型号同版本，运行同一套 IEC 应用；一台 active、一台 standby |
| 冗余链路 | 两台 PLC 之间的普通以太网连接，使用 TCP/UDP，默认端口 1205/1206；交换状态与同步数据 |
| EtherCAT 网口 | 每台 PLC 的主端口与冗余端口，接现场总线；组合线缆冗余时四个 MAC 都要填 |
| CmpRedundancy | 运行时组件：角色分配、数据同步、通信状态监视 |
| CmpRedundancyConnectionIP | 运行时组件：建立冗余链路的 IP 连接 |
| Redundancy Configuration 对象 | 开发侧配置入口：任务、超时、现场总线、注册区、状态页 |
| Redundancy 与 VisuRedundancy 库 | IEC 侧接口：读状态、切换角色、按需同步、可视化切换 |

EtherCAT 线缆冗余是 EtherCAT 主站参数里的 Redundancy 选项（表 2 Redundancy EtherCAT NIC Settings），解决链路单点，配置见 1.4.3。CODESYS 控制器冗余是 Redundancy Configuration 对象加 CmpRedundancy 与 CmpRedundancyConnectionIP 组件，由两台 PLC 组成 active 与 standby，解决控制器单点，配置见 1.4.4。两者组合时，官方配置界面为两台 PLC 各提供主端口与冗余端口字段，见 1.4.5。

层间关系是：线缆冗余不会因为有了控制器冗余就自动失效，控制器冗余也不会因为接了环就能容忍断线；两层各自独立配置、各自独立验证。

### 1.4.2 许可与版本要求

CODESYS 侧的冗余是付费许可、版本门槛与平台限制三件事，先确认这三件，再配置接线。

#### （1）CODESYS Redundancy SL

CODESYS Redundancy SL 的 Store 货号为 2302000040，标价 €110.00 不含税。官方描述是：为 CODESYS SoftPLC 系统实现冗余控制系统的扩展。版本要求为 Development System V3.5.17.10 或更高，Runtime 为 CODESYS Control V4.1.0.0 或更高、V3.5.17.10 或更高。平台要求为 CODESYS SoftPLC，不适用于嵌入式设备；需要两台同型号同版本的 SoftPLC 与 TCP/IP。

官方列出的限制有四条：同步只限于一个任务；任务执行期间 IEC 定时器被锁定；同步阶段应用数据在两个周期之间被复制；指针与其他系统资源必须存放在各自设备本地。更细的限制见 1.4.6。许可为单设备授权（软容器或 CODESYS Key）；演示模式运行 2 小时后需要手动重启。

#### （2）CODESYS EtherCAT Master SL

CODESYS EtherCAT Master SL 的 Store 货号为 2303000018，标价 €150.00。版本要求为 Development System V3.5.17.0 或更高、CODESYS Control V3.5.4.0 或更高，并需要附加的 SysEthernet。

#### （3）CODESYS Connectivity Redundancy SL

CODESYS Connectivity Redundancy SL 的 Store 货号为 2302000045，标价 €179.00 不含税。它只解锁 Modbus TCP Client 与 OPC UA Server 的冗余通信，官方说明是该特性可以脱离 CODESYS 冗余、只在单台控制器上独立使用。它与 EtherCAT 无关，不能当成 EtherCAT 冗余的许可。

#### （4）Redundancy Toolkit 名称

Store 里没有名为 Redundancy Toolkit 的商品，按 Store 检索无精确同名结果；工程侧附加组件的名字是 CODESYS Redundancy Configuration。CODESYS 官网另有一个名为 Redundancy Toolkit 的产品介绍页，该页正文目前无法取到（站点返回 429 限流），因此不据此页作结论；购买与许可的正式名称以 Store 为准，即 CODESYS Redundancy SL，货号 2302000040。

平台支持范围只有 Store 页的 CODESYS SoftPLC systems (not for embedded devices)，没有更细的 Control Win、Linux、RTE 逐项清单。官方另有示例工程（Sample project for configuring redundant PLCs）与官方视频（YouTube: pbOw670ZRW4），提供了与本节步骤对应的操作演示。

（来源：CODESYS Store Redundancy SL 页、EtherCAT Master SL 页、Connectivity Redundancy SL 页；CODESYS 官方帮助《CODESYS Redundancy Configuration》）

### 1.4.3 线缆冗余的配置步骤

线缆冗余只改一处参数加一次接线：在主站设备编辑器里勾选 Redundancy 并填第二块网卡，然后把最后一个从站的 OUT 接回主站第二个以太网口。线缆冗余不需要 Redundancy Configuration 对象，也不涉及两台 PLC 的冗余链路，和 1.4.4 的控制器冗余是两件独立的事。

1. 在设备树里选中 EtherCAT 主站（MainDevice），打开设备编辑器，切到 General 选项卡。
2. 在表 1 EtherCAT NIC Settings 中找到 Target address (MAC) 行，点 Options，勾选 Redundancy。该选项的说明是：当总线构造为环形拓扑并需要支持冗余时启用；开启后即使电缆断裂，EtherCAT 网络仍保持可用。
3. 勾选后出现表 2 Redundancy EtherCAT NIC Settings。该表只在勾选 Redundancy 后显示，用于定义附加网卡的参数。
4. 在表 2 里按与主网卡相同的字段填写第二块网卡：Target address (MAC)、Source address (MAC)、Network name，可用 Select network by MAC 或 Select network by name 二选一，也可直接点 Scan。Scan 的作用是扫描网络中当前可用的目标设备 MAC 或名称。
5. 硬件接线：把电缆从最后一个节点接到主站上额外的以太网端口，线型拓扑即扩展为环形拓扑。
6. 网卡要求：该接口上不得运行其它现场总线或附加网络流量；EtherCAT 应使用专用网卡，否则无法保证实时性。
7. 驱动要求分平台：CODESYS Control Win SL 需要 Npcap（SP18 及更早版本用 WinPCap，且不得同时安装 Npcap）；CODESYS Control RTE SL 不需要 WinPCap 或 Npcap，但要在 Windows 设备管理器里把默认网卡驱动换成 CODESYS 专用驱动，并在 CODESYSControl_User.cfg 中启用 CmpEt100Drv、CmpEt1000Drv、CmpRTL81x9Mpd、CmpRTL8169Mpd。

新建工程并在设备树里用 Add Device 插入 EtherCAT 主站的具体菜单路径，官方帮助书没有对应的逐步页，操作按常规做法执行，界面差异以实际版本为准。

（来源：CODESYS 官方帮助《EtherCAT》General 页；ETG 官网《EtherCAT Technology》1.7；CODESYS Control Win SL 与 RTE SL 帮助）

### 1.4.4 控制器冗余的配置流程

配置前要求两台 PLC 已运行、工程已打开、PLC 1 的通信参数已设置。

1. 设备树选中 Application，添加 Redundancy Configuration 对象。冗余编辑器打开后，Redundancy State 以图形显示冗余系统，PLC 1 的通信设置已自动带入。
2. 若 PLC 1 显示 Components not loaded，说明该运行时没有激活冗余组件，需要先解决许可或组件问题再继续。
3. 点 Set Active Path PLC 2，弹出 Select Device 对话框，在检测到的设备中选一台作为 PLC 2。
4. 进入 Redundancy Settings → General，用 Browse 设置 IP address PLC 1 与 IP address PLC 2。官方说明是：冗余使用自己的协议，与 CODESYS 通信协议无关；示例端口为 1205。
5. 配置 Redundancy task name（示例 MainTask）、Timeout (ms)（示例 30）、Synchronisation timeout (ms)（示例 0）。
6. 切到 Fieldbus Settings 选项卡完成现场总线配置，见 1.4.5。
7. 点 Write 把冗余设置写入 PLC。General 与 Fieldbus Settings 页都有 Read 和 Write：Read 读回当前设置，Write 把设置传到两台设备。这些设置此时尚未写入 CFG 文件，只有在 PLC 停止时才会写入。
8. 执行 Online → Login。
9. 选择 Login with download，把应用下载到 PLC 1。
10. 停止两台 PLC 的运行时系统（runtime system），而不是只在 Online 菜单里停止应用。
11. 只启动 PLC 1：boot project 被下载到 PLC 1，PLC 1 处于 standalone；随后只启动 PLC 2。
12. PLC 2 启动时执行同步，应用与数据从 PLC 1 传到 PLC 2；最终 PLC 1 为 active、PLC 2 为 standby。

![控制器冗余的启动与同步顺序](../../../../img/ethercat/冗余/冗余图-1.4.4-控制器冗余启动同步顺序.png)

<details>
<summary>结构图源码</summary>

```mermaid
flowchart TD
A[Redundancy Settings 配置完成并 Write] --> B[Online 菜单 Login，选择 Login with download，下载到 PLC 1]
B --> C[停止两台 PLC 的 runtime system]
C --> D[只启动 PLC 1：下载 boot project，PLC 1 处于 standalone]
D --> E[再启动 PLC 2：经冗余链路把应用与数据从 PLC 1 同步到 PLC 2]
E --> F[PLC 1 = active，PLC 2 = standby]
```

</details>

（来源：CODESYS 官方帮助《CODESYS Redundancy Configuration》Getting Started 页、Redundancy Settings → General 页）

### 1.4.5 线缆冗余与控制器冗余的组合配置

组合配置落在 Redundancy Settings → Fieldbus Settings 选项卡。该选项卡用于配置现场总线以实现冗余运行。官方总览页列出 EtherCAT、PROFINET、CANopen，Fieldbus Settings 页只列 EtherCAT 与 Profibus；实际可用范围以所用版本的选项卡为准。EtherCAT Master NIC settings 决定哪块网卡用于 EtherCAT 通信以及它在 EtherCAT 中的行为。选 EtherCAT 后要给两台 PLC 各填主端口与冗余端口两个 MAC，共 4 个字段：

- Source address (MAC) PLC 1：PLC 1 网卡的主端口，对应 EtherCAT 主站地址。
- Source address (MAC) PLC 1 redundancy：PLC 1 网卡的冗余端口。
- Source address (MAC) PLC 2：PLC 2 网卡的主端口，用于 EtherCAT，与上面的地址不同。
- Source address (MAC) PLC 2 redundancy：PLC 2 网卡的冗余端口。

Browse 按钮可扫描网卡，弹出 Select Network Adapter 对话框。该页同样有 Read 和 Write：Read 读回当前设置，Write 写入两台设备。

该页面的 Important 提示是：EtherCAT 是硬实时现场总线协议，网卡属性必须精确、正确配置；两台 PLC 上的网卡设置都必须正确，这一点需要现场验证。

工程侧只有一套设备树，即同一个 EtherCAT 主站与同一套从站配置；两台 PLC 运行同一个 IEC 应用与同一个 boot application，boot application 在两台 PLC 上完全相同。冗余链路的 IP 与端口（如 1205）和 EtherCAT 网卡不是同一个接口，这与 1.4.3 第 6 条专用网卡的要求一致。

该组合只有界面与字段级官方依据，没有官方明文直述两者可并用，因此不作为官方明文支持引用；1.4.6 的 DC 限制条目直接限制了可用范围。

（来源：CODESYS 官方帮助《CODESYS Redundancy Configuration》Fieldbus Settings 选项卡页）

### 1.4.6 冗余配置的限制条件

带分布式时钟的 EtherCAT 伺服驱动器不支持。官方的理由是 redundancy extension 更面向流程工业而非工厂自动化，因此不支持带 distributed clocks 的 EtherCAT 驱动器，但支持 EtherCAT I/O。CODESYS SoftMotion 与 CODESYS Redundancy Configuration 不能组合，使用冗余时无法满足 SoftMotion 的时序要求。只有循环任务可以同步，且只有一个冗余任务被同步；Event、Status、Freewheeling 任务不能参与同步，其他任务仍会运行，但不与 standby 同步。

冗余链路应只用于冗余通信，不要与其它流量共用。加入冗余消息后，任务的执行时间会变长。超时值必须大于任务抖动与冗余消息传输时间之和；超时后等待的一方会认为对方已经停止运行，两台 PLC 都可能转 standalone，导致同步丢失与现场总线通信问题。若冗余任务被中断或延迟，同步消息可能在超时后才到达：AutoSyncEnable=0 时，另一台转 standalone；AutoSyncEnable=1 时，另一台先转 standalone，收到迟到消息后转 simulation，再尝试重新连接。处理办法是给冗余任务较高优先级、启用比冗余超时更短的看门狗任务，或手动同步。IEC 定时器在任务执行期间被冻结，官方指出这可能在切换 PLC 时造成输出值跳变；TON 等定时器调用在当前任务扫描内保持同一值，需要等待时应采用非阻塞方式，不能依赖定时器在当前扫描内变化。

POINTER TO、REFERENCE TO、INTERFACE 以及接口实例不适用于同步应用；指针不能放在冗余区，编译时会告警，可用设备描述文件条目 Redundancy DisablePointerChecks="true" 关闭检查，关闭检查不等于安全。Map on Existing（把 I/O 映射到已有变量）不推荐，因为这类变量不在输入输出数据区，不会被同步。带写权限的网络变量不能使用，只读网络变量可以使用；文件访问不应使用，文件句柄必须放在非冗余区，且不能跨 PLC 共用。

两台 PLC 必须配置相同的用户名和密码，否则 write variable、online change 等在线服务不会送到 standby。初始配置要求两台同型号同版本的 SoftPLC；boot project 必须能在两台上加载运行，官方称附加功能支持运行时版本的平滑升级。冗余模式下不能修改应用名或任务名；改完要重新配置两台 PLC。boot application 更新、注册区传输或冗余周期出错时，PLC 进入 error 模式，需要重新同步或重启。

Bootup timeout (ms) 默认 5000，决定 EtherCAT 主站等待所有已连接从站初始化多久；在此期间从站必须完成启动与配置阶段并准备好运行，超时则主站在系统启动时报超时并把总线置为错误状态。这是冗余设置里唯一直接出现 EtherCAT 字样的超时参数。

（来源：CODESYS 官方帮助《CODESYS Redundancy Configuration》Restrictions 页、Redundancy Settings 页）

### 1.4.7 冗余参数对照表

界面参数与配置文件键一一对应，两个超时值必须按现场抖动实测后填写，不能照抄示例。

| 界面参数名 | 配置文件键 | 含义与建议 |
|---|---|---|
| Timeout (ms) | StandbyWaitTime | 等待 active 响应的时间；超时则 passive 转 standalone，任务执行会延迟该时长；建议大于最大任务抖动与冗余消息最大传输时间；示例 50 |
| Synchronisation timeout (ms) | SyncWaitTime | 同步等待时长；超时 standby 转 standalone；默认值等于 StandbyWaitTime（预设 30 ms）；日志出现 “Synchronization terminated after x ms because of SyncWaitTime” 或 “Synchronization occurs after x ms” |
| Bootup timeout (ms) | BootupWaitTime | 默认 5000；含义见 1.4.6，等待从站初始化，超时则总线置错 |
| Redundancy task name | RedundancyTaskName | 被同步的那一个循环任务名，示例 MainTask |
| 配置文件另有 | TcpWaitTime / LockTimeout / PlcIdent / DataSyncAlways / Bootproject | TcpWaitTime 示例 2000、LockTimeout 示例 20；PlcIdent 标识冗余对；DataSyncAlways=1 表示每周期同步数据；Bootproject 控制 boot application 行为，示例 Application |

General 页的 Runtime Settings 区还有 Auto sync、Data sync always、Debug messages、Record the needed sync time in system trace 四个开关。Auto sync 控制连接恢复后是否自动同步第二台 PLC；Data sync always 对应配置文件中的 DataSyncAlways=1；跟踪开关对应 EnableSyncTimeTrace，默认 0。

冗余链路使用一对端口：Port 参数用于 UDP，TCP 使用 Port+1；默认 Port 1205，对应 UDP 1205、TCP 1206。防火墙需放行这两个端口；使用 WebVisu 时还要放行 TCP 1207，使用非周期数据时放行 TCP 1208。官方建议为冗余通信使用单独的端口或网络接口。

冗余链路默认使用 TCP 或 UDP，也可以按要求通过厂商专用通信组件提供；可启用第二条冗余链路（Use two redundant links），用 CmpRedundancyConnection 库的 GetConnectionInfo 查询。官方提醒两条链路时性能更差，但断掉其中一条不影响冗余状态。

CODESYS Control Win 的配置文件片段如下（两台的 PlcIdent 分别为 1 和 2）：

```ini
[CmpRedundancyConnectionIP]
Link1.IpAddressLocal=192.168.56.1
Link1.IpAddressPeer=192.168.56.101
Link1.Port=1205

[CmpRedundancy]
BootupWaitTime=5000
TcpWaitTime=2000
StandbyWaitTime=50
LockTimeout=20
Bootproject=Application
RedundancyTaskName=MainTask
PlcIdent=1
```

（来源：CODESYS 官方帮助《CODESYS Redundancy Configuration》Redundancy Settings → General 页、Synchronize Data 页）

### 1.4.8 同步数据与同步方式

注册区域（Registered Areas）里的变量才会被同步。Redundancy Configuration 对象存在时，PROGRAM 与 GVL 变量默认全部标为 AREA_INPUT 并注册；第二台 PLC 启动时，带 AREA_INPUT 的冗余数据先从 active PLC 一次性复制过来，然后进入 standby。要排除本地数据，在 Registered Areas → Variables 里取消勾选对应对象，变量改为 AREA_NONE。

每周期同步由 [CmpRedundancy] DataSyncAlways=1 控制；未设置时可在 IEC 代码中调用 RedundancySynchronizeData() 按需同步，复制发生在任务周期开始时。RDCY.Synchronize() 用于重新建立两台 PLC 之间的同步（重连），不是只同步数据，两者不要混用。

除 AREA_INPUT 外，还有两种区域类型：AREA_SYNCHRO 在每个任务周期由 active 传到 standby，AREA_PASSIVE 由 standby 传到 active。它们不能在界面上分配，需要在 cbDownloadDone 回调里用 AreaRegister 注册，并且必须在应用启动前完成。

IEC 时基（TIME、TON、TOF）的值每个 PLC 周期从 active 传到 standby；系统时间（如 SysTimeGetMs）不传输，每台 PLC 使用本地时间。SyncWaitTime 的默认值等于 StandbyWaitTime，预设 30 ms。

boot application 在两台 PLC 上完全一致，升级时只下载到 active，standby 在同步时自动获得新版本。应主动排除现场总线诊断数据、本地冗余状态、文件句柄等本地性数据，否则可能造成两台不一致。

standby 侧的行为是：standby 模式的 PLC 也会读取所连接现场总线系统（示例为 EtherCAT）的输入，并通过冗余链路持续与 active PLC 同步；standby 在配置时间内收不到 active 消息，则转 standalone 并接管现场总线 I/O。任务执行通过在每段 IEC 任务前后经冗余链路交换的消息来同步；没有固定的 active，角色由启动顺序决定。

（来源：CODESYS 官方帮助《CODESYS Redundancy Configuration》总览页、Registered Areas 页、Synchronize Data 页、Use Redundant System 页）

### 1.4.9 运行操作与切换确认

Redundancy State 页以图形显示 PLC 1 与 PLC 2 的状态（Active、Standby、Standalone、Simulation、Error、Unknown），并提供 Set Path PLC 1、Set Path PLC 2、Swap PLC Paths、Activate、Switch over、Synchronize、Simulation 按钮。Activate 把 simulation 状态的 PLC 切为 Active，另一台约 10 秒后同步，但变量值不同步；Switch over 把 Active 切为 Standby；Synchronize 在 simulation 或 error 状态下让该 PLC 与当前 active 同步并转 Standby；Simulation 把 Standby 切为 Simulation。

在线修改用 Online → Login → Login with Online Change。应用在 PLC 1 更新，PLC 2 进入 simulation，约 10 秒后重新同步，随后恢复 active/standby。

下载只能对 active 操作。Login with download 后，PLC 1 的应用停止并重新下载，PLC 2 进入 simulation 并每 10 秒尝试同步；如果超过 10 秒仍未恢复，PLC 2 进入 error 模式，但仍会继续尝试。启动 PLC 1 后同步开始，应用与数据传到 PLC 2。对 standby 下载不被支持，会提示需要登录 active PLC。

组件不提供自动重连，断开后需要重新建立连接。可在 standalone 且连接可用时用 RDCY.Synchronize() 触发；检查两台应用是否一致时，连接 PLC 2 登录，若没有下载提示，说明应用一致。

故障模拟的官方做法是：运行时停掉 PLC 1，图形显示 PLC 1 为 Unknown、PLC 2 立即转 Standalone；重启 PLC 1 后 PLC 1 转 Standby、PLC 2 转 Active。IEC 程序用 bResult := RDCY.GetRedundancyState(ADR(sReduState)) 读状态（示例常量 RS_CYCLE_ACTIVE、RS_CYCLE_STANDALONE），另有 GetConnectionState()、GetPlcIdent()、SwitchToActive()、SwitchToStandby()；连接级信息用 CmpRedundancyConnection 库的 GetConnectionInfo 查询，同步耗时可用 EnableSyncTimeTrace。Log 页列出 PLC 记录器中的历史冗余事件，PLC 2 上的 Log 页与 PLC 1 设备编辑器的同名页都可查。

EtherCAT 侧的 xSyncInWindow（IoDrvEthercat）表示所有从站同步是否在窗口内，IoDrvEtherCAT 库可在总线运行时读写单个参数。

（来源：CODESYS 官方帮助《CODESYS Redundancy Configuration》Redundancy State 页、Log 页、Use Redundant System 页、Synchronize Data 页；CODESYS EtherCAT 从站诊断帮助页）

### 1.4.10 WebVisu 与冗余系统

Redundancy Settings → Visualization 选项卡用于把 WebVisu 客户端接到冗余系统。勾选 Enable 后，任务配置增加 VISU_REDUNDANCY_TASK，库管理器加入 VisuRedundancy 库；在 Switchover IP addresses 中填两台 PLC 的 IP 或主机名，WebVisu 端口默认 8080；可启用 TLS，接收与发送超时默认 5000 ms 与 10000 ms；Use redundancy link configuration 可以复用冗余链路的通信设置。该功能要求 CODESYS Visualization 附加组件 V4.9.0.0 以上、Redundancy Configuration 附加组件 V4.3.0.0 以上。切换时客户端几乎不中断；下载后如需保持当前画面，可启用 Seamless download。

（来源：CODESYS 官方帮助《CODESYS Redundancy Configuration》Visualization 选项卡页）

### 1.4.11 常见故障与排查

下表按现象、可能原因、处理三列列出 CODESYS 冗余配置中最常见的问题。

| 现象 | 可能原因 | 处理 |
|---|---|---|
| PLC 1 显示 Components not loaded | 运行时没有冗余组件或许可 | 确认 CmpRedundancy、CmpRedundancyConnectionIP 与许可已激活 |
| standby 一直不同步，日志提示 SyncWaitTime 超时 | 同步超时太短或链路太慢 | 逐步增大 Synchronisation timeout；用 system trace 看实际同步耗时 |
| 两台同时进入 simulation | 冗余任务被中断或延迟，AutoSyncEnable 行为导致 | 提高冗余任务优先级、启用比冗余超时更短的看门狗任务，或手动同步 |
| PLC 进入 error 模式 | boot application 更新、注册区传输或冗余周期出错 | 重新同步或重启 |
| 无法下载到 standby | 只允许下载到 active | 登录 active PLC 后再下载 |
| 在线修改后 standby 收不到在线服务 | 两台 PLC 用户名或密码不同 | 两台配置相同的用户名与密码 |
| WebVisu 不切换 | 切换地址、端口、TLS 或超时设置不对 | 检查 8080、Switchover IP addresses、TCP 1207 与超时 |
| 防火墙阻断冗余通信 | 未放行冗余链路的 TCP/UDP 端口 | 放行 UDP 1205、TCP 1206；用 WebVisu 时放行 TCP 1207，用非周期数据时放行 1208 |

（来源：CODESYS 官方帮助《CODESYS Redundancy Configuration》Getting Started 页、Restrictions 页、Use Redundant System 页、Visualization 选项卡页）

## 1.5 选型与实施检查清单

按主站、从站、网络、DC、诊断五类逐项核对，再决定采用哪条路线；任何一项无法确认，都要回到对应小节核对边界。每项括号内标注依据小节。

### （1）主站侧

- [ ] 确认主站是否支持线缆冗余特性：TwinCAT 需 cable redundancy 增补（TF6220），KINGSTAR 需 Cable Redundancy Package，开源方案可用 SOEM（nicdrv 的 redundant 选项或 ECT_RED_DOUBLE）或 IgH/EtherLab（EC_HAVE_REDUNDANCY 与 ecrt_master_link_state）；不支持的主站即使接成环也没有冗余能力（见 1.1.5）。
- [ ] 明确需要的冗余层级：只要链路冗余（见 1.1），还是主站本身也要热备（见 1.2）。
- [ ] 主站冗余路线选定后，写清切换判据（看门狗、心跳、外部开关量）与生效时间，并标注必须实测（见 1.2.5、1.2.9）。
- [ ] 两主站的互斥机制是否明确：只有 ACTIVE 写总线加看门狗仲裁，还是物理层 2 选 1 开关（见 1.2.5、1.2.6）。
- [ ] 是否接受厂商文档不给切换时间这一事实，并把切换时间写入自测大纲（见 1.2.9）。
- [ ] 若选用物理层切换器，外部触发信号由谁产生、故障判据由谁给出（切换器自身不做判断）（见 1.2.6）。
- [ ] CODESYS 路线：已确认许可与版本（Redundancy SL 2302000040、EtherCAT Master SL 2303000018；两台同型号同版本 SoftPLC；Dev System 与 Runtime 版本满足要求）。
- [ ] CODESYS 路线：是否用到 CODESYS SoftMotion，与 Redundancy Configuration 不能组合。
- [ ] CODESYS 路线：Bootup timeout（默认 5000 ms）与从站的实际上电与初始化时间匹配。
- [ ] CODESYS 路线：冗余链路只用于冗余通信，防火墙放行 UDP 1205 与 TCP 1206；使用 WebVisu 时放行 TCP 1207，使用非周期数据时放行 TCP 1208。
- [ ] CODESYS 路线：确认只有一个循环任务被同步，其他任务不与 standby 同步；关键逻辑放在冗余任务内。
- [ ] CODESYS 路线：下载与在线修改只对 active 操作，standby 自动同步；不要尝试对 standby 下载。

### （2）从站侧

- [ ] 确认从站是否全部落在冗余环内；接在分支或耦合设备后面的从站不在保护范围（见 1.1.2、1.1.6）。
- [ ] 确认从站 ESC 支持并已正确配置环路控制（DL Control 0x0100–0x0103 的 auto 或 auto-close 档）（见 1.1.3）。
- [ ] 明确从站无需任何改造即可参与线缆冗余，不要把改造从站当成线缆冗余的实施动作（见 1.1.2）。
- [ ] 若考虑双 ESC 或双 PHY 从站一类构想，先接受它没有公开依据、需自行定制与验证（见 1.2.8）。
- [ ] 明确从站会不会因看门狗自主退出 OP（AL Status 0x001A、0x001B、0x002C，PDO 看门狗超时进安全状态），并据此设计恢复流程（见 1.2.8）。

### （3）网络与接线

- [ ] 线型网络已把最后一个从站的 OUT 接回主站第二个以太网口（见 1.1.2）。
- [ ] 未把交换机或集线器引入冗余链路（官方方案不需要有源基础设施；交换机能否串入冗余环未找到权威来源）（见 1.1.2、1.1.4）。
- [ ] 第二个网卡已正确指定：TwinCAT 需接到从站侧指定的 Redundancy Port，CODESYS 需在 Redundancy EtherCAT NIC Settings 中指定（见 1.1.5）。
- [ ] 已明确现场走线与接插件的防护要求（断线是本方案要容忍的对象，不能假设它不会发生）。
- [ ] 若涉及主站冗余接线，把待厂商文档确认的接线细节单独列出，不与官方口径混写（见 1.2.4）。
- [ ] CODESYS 路线：EtherCAT 网口为专用网卡、未运行其它现场总线或额外网络流量；Control Win SL 已装 Npcap（或 SP18 及更早版本用 WinPCap），Control RTE SL 已换专用驱动。
- [ ] CODESYS 路线：Redundancy Settings → Fieldbus Settings 里 PLC 1、PLC 1 redundancy、PLC 2、PLC 2 redundancy 四个 MAC 字段都已填对并在两台 PLC 上验证。

### （4）分布式时钟（DC）

- [ ] 若启用 DC 与冗余的组合，确认硬件条件：倍福体系需 CU2508 类端口倍增器，冗余端口自动成为 DC ReferenceClock，启动时环必须闭合，不支持外部 DC 同步（见 1.1.6）。
- [ ] 规范侧确认组合要求（ETG.1500 6.1.6 Redundancy with DC）。
- [ ] 主站切换场景下预留重新同步 DC 与把从站重新带回 OP 的流程与时间预算（见 1.2.8、1.2.9）。
- [ ] CODESYS 路线：现场是否使用带分布式时钟（DC）的 EtherCAT 伺服驱动器；若使用，则不能采用 CODESYS 冗余方案（官方明确不支持）。

### （5）诊断与验证

- [ ] 会读基础状态：DL Status 0x0110（bit4/5 端口物理链路、bit8/10 环路开闭、bit9/11 端口通信是否建立）（见 1.1.3）。
- [ ] 已启用并会读诊断计数：Lost Link Counter 0x0310–0x0313（仅在 Auto 或 Auto-Close 档计数）、RX Error Counter 0x0300–0x0307、Forwarded RX Error Counter 0x0308–0x030B、ECAT Processing Unit Error Counter 0x030C（见 1.1.3）。
- [ ] 已按 WKC 口径验收：冗余模式下主站合并两个网口收到的帧，并把两帧的 Working Counter 相加校验；伙伴帧未返回即按冗余故障处理（见 1.1.3）。
- [ ] 已做断线试验：拔掉环内任一网段，确认恢复时间小于 15 µs、最多影响一个通信周期口径下的实际行为、WKC 满足、输出保持（见 1.1.3、1.1.4）。
- [ ] 已做单故障与第二故障的分级试验：第二个故障按多处中断时必须恢复全部连接才能恢复正常通信的口径验证，并记录实测到的掉站范围（见 1.1.6、1.3.3）。
- [ ] 主站热备场景另做：切换后从站是否退出 OP、DC 是否需重新同步，均留下实测记录（见 1.2.8、1.2.9）。
- [ ] 主站热备场景另加：切换后第一帧 PDO 与切换前最后一帧的连续性，判据须自行定义并实测（见 1.2.9、1.2.8）。
- [ ] 已用抓包确认双口各发一份帧与两帧 WKC 相加的口径（方法见 1.1.5（4））。
- [ ] CODESYS 路线：两台 PLC 的用户名与密码一致（否则在线服务不会送到 standby）。
- [ ] 切换验证：用 Redundancy State、Log 页、RDCY.GetRedundancyState() 留下切换实测记录；抓包时从冗余线一侧抓（主线 WC 与 PDO 恒为 0 属正常）。

## 附录 A 术语与缩略语

术语按同一术语全文统一处理，英文并列给出，便于对照英文资料与规范原文。

| 术语（中 / 英） | 释义 |
|---|---|
| 主站 MainDevice（旧称 Master） | EtherCAT 网络中组织通信、发帧的一方；ETG 官网已全面改用 MainDevice。 |
| 从站 SubDevice（旧称 Slave） | 接收并处理帧、执行 I/O 与驱动的设备；标准形态是一个 ESC 加 2~3 个端口。 |
| 线缆冗余 Cable Redundancy | 把线型网络首尾闭合为环，链路断开时由 ESC 自动折返、主站合帧后继续运行，恢复时间小于 15 µs。 |
| 主站冗余 MainDevice Redundancy / Hot Standby | 用一台备用主站接管失效的 ACTIVE 主站；ETG 只给出可以实现的表述，没有专门规范编号。 |
| ESC（EtherCAT Slave Controller） | 从站控制器芯片；环路控制、状态寄存器与诊断计数都由它提供。 |
| DL（Data Link，数据链路层） | EtherCAT 从站 ESC 里负责端口开闭、链路状态与诊断计数的那一层；正文的 DL Control 与 DL Status 都在这一层。 |
| 寄存器（Register） | 芯片内按地址编号存放的配置位与状态位；写作 0x0100 即地址 0x0100 的那一格。 |
| 位（bit） | 寄存器里的一位二进制数；一个 16 位寄存器可拆成 16 位，按 bit0~bit15 编号。 |
| 环路控制 Loop Control | ESC 每端口的开闭环档位（auto、auto-close、manual open、always open、always closed），依据端口物理链路状态动作。 |
| Hot Connect | 基于 Configured Station Alias，支持运行中插拔预配置网段；其小于 15 µs 指检测时间，与线缆冗余的恢复时间不是同一个数。 |
| WKC（Working Counter） | 帧被从站成功处理的计数器；冗余模式下主站把两个网口两帧的 WKC 相加校验。 |
| PDO（Process Data Object） | 周期性过程数据（I/O 值、轴指令等），冗余与热备真正要保证连续的正是它。 |
| DC（Distributed Clocks） | 分布式时钟，用于从站间同步采样与输出；与冗余组合有专门条件（ETG.1500 6.1.6）。 |
| OP（Operational） | 从站的运行状态；同步错误或看门狗会让从站自主退出 OP。 |
| AL Status | 从站应用层状态字；常见错误码 0x001A 同步错误、0x001B SM 看门狗、0x002C 致命 SYNC 错误。 |
| SM（SyncManager） | 从站的通信缓冲管理单元；其看门狗超时会导致进安全状态。 |
| EoE（Ethernet over EtherCAT） | 把普通以太网帧隧道进 EtherCAT 的机制；acontis 方案可用它互联主备。 |
| EAP（EtherCAT Automation Protocol，ETG.1005） | 主站间过程数据的发布订阅协议包；不是主备心跳通道。 |
| Feature Pack（FP） | ETG.1500 中按能力分档的可选特性包；线缆冗余在主站侧是 FP Cable Redundancy。 |
| Configured Station Alias | 从站的可配置别名地址；Hot Connect 依赖它标识预配置网段。 |
| SOEM（Simple Open EtherCAT Master） | 开源 EtherCAT 主站协议栈；支持线缆冗余（两个网口同时收发）。 |
| IgH / EtherLab | 开源 EtherCAT 主站协议栈；支持线缆冗余，但双故障不能处理。 |
| 无扰切换（bumpless transfer） | 控制工程通用术语，指切换过程不产生扰动；EtherCAT 官方不使用 bumpless 一词，官方口径是“最多影响一个通信周期”。 |
| 转发式与嗅探式（forwarding / sniffing） | 协议栈级热备中备机接总线的两种方式：前者在线转发帧，后者只监听总线帧。 |
| 看门狗时间 | 备机判定 ACTIVE 失效的阈值；多台备机用不同、可随机化的时间避免同时抢占总线。 |
| failover | 故障切换动作本身，即备用方接管。 |
| Redundancy NIC Settings | CODESYS EtherCAT 主站启用 Redundancy 后，必须指定冗余网卡的设置区域。 |
| CH440G | 沁恒微电子 4 路 2:1 低阻宽带双向模拟开关；西电论文方案用它做网口 2 选 1 切换。 |
| TF1100 / TF6220 | 倍福 TwinCAT 3 的控制器冗余（TF1100）与 EtherCAT 线缆冗余（TF6220）产品。 |
| ECX-Master-Selector | esd 的物理层主站切换器：外部开关量触发，在两台主站之间切换一条带线缆冗余的网络。 |
| ETG.1500 | EtherCAT Master Classes：主站能力分档与特性包（含 FP Cable Redundancy、6.1.6 Redundancy with DC）。 |
| ETG.1005 | 主站间过程数据通信（EAP）协议包。 |
| ETG.2200 | EtherCAT SubDevice Implementation Guide（旧称 Slave Implementation Guide）；用于说明 EtherCAT 帧以 EtherType 0x88A4 识别。 |
| ETG.1510 | Profile for Master Diagnosis Interface（主站诊断接口行规），与冗余无关。 |
| 100BASE-TX | 从站网口的物理层，实际使用 TD+、TD−、RD+、RD− 共 4 根信号线。 |

## 附录 B 参考资料

参考资料按 ETG 官方、厂商官方、标准与论文三级分类列出，共 64 条（ETG 官方 11 条、厂商官方 49 条、标准与论文 4 条），与正文中的内联来源一一对应。

### B.1 ETG 官方（11 条）

1. ETG 官网《EtherCAT Technology》（拓扑、高可用性章节、小于 15 µs、Hot Standby、Hot Connect）— https://www.ethercat.org/en/technology.html
2. ETG 中文站《EtherCAT 技术》对应章节 — https://www.ethercat.org.cn/cn/technology.html
3. ETG.1500《EtherCAT Master Classes》（Feature Pack 清单、FP Cable Redundancy、6.1.6 Redundancy with DC）— https://www.ethercat.org/download/documents/ETG1500_V1i0i2_D_R_MasterClasses.pdf
4. ETG 官方文档总目录（用于核对规范编号是否存在）— https://www.ethercat.org/en/downloads.html
5. ETG.1510 页面：Profile for Master Diagnosis Interface（主站诊断接口行规）— https://www.ethercat.org/en/downloads/downloads_BC1B4EC2069B44A8969ACEE56715D557.htm
6. ETG 官方中文宣传册 — https://www.ethercat.org/download/documents/ETG_Brochure_cn.pdf
7. ETG.2200《EtherCAT SubDevice Implementation Guide》（旧称 Slave Implementation Guide；所引 PDF 文件名沿用旧称；帧以 EtherType 0x88A4 识别）— https://www.ethercat.org/download/documents/ETG2200_V3i2i0_G_R_SlaveImplementationGuide.pdf
8. ETG 官方诊断材料《EtherCAT Diagnosis for Users》（0x001A、0x001B、0x002C）— https://www.ethercat.org/download/documents/ethercat_diagnosis_for_users.pdf
9. ETG 产品目录：esd ECX-Master-Selector（Components > Switches）— https://www.ethercat.org/en/products/9CD56AFDCB73471C972B0B658CCC628E.htm
10. ETG 产品目录：从站控制器（单 ESC 加 2~3 个端口）— https://www.ethercat.org/en/products/8C60B1FEEB044073909C85090EF13309.htm
11. ETG 官方《EtherCAT Master-independent diagnostic interface》介绍材料（主站诊断接口，ETG.1510 行规说明材料）— https://www.ethercat.org/download/documents/EtherCAT_Master-independent-diagnostic-interface_Introduction.pdf

### B.2 厂商官方（49 条）

1. TwinCAT 3 InfoSys《Redundancy Mode》（双口发帧、Off、Second Adapter、Adapter Reference）— https://infosys.beckhoff.com/content/1033/tc3_io_intro/1446583307.html
2. TwinCAT 3 InfoSys：CU2508（线缆冗余与 DC 的条件）— https://infosys.beckhoff.com/content/1033/cu2508/2129825163.html
3. TwinCAT 3 InfoSys：EtherCAT Redundancy（即线缆冗余）— https://infosys.beckhoff.com/content/1033/tcethercatredundancy/11379114891.html
4. TwinCAT 3 InfoSys：EAP 说明 — https://infosys.beckhoff.com/content/1033/eap/1521519371.html
5. TwinCAT 3 InfoSys：Hot Connect 原理 — https://infosys.beckhoff.com/content/1033/ethercatsystem/2469078667.html
6. Beckhoff TF1100（TwinCAT 3 Controller Redundancy）产品页 — https://www.beckhoff.com/en-en/products/automation/twincat/tfxxxx-twincat-3-functions/tf1xxx-system/tf1100.html
7. Beckhoff TwinCAT 3 冗余产品线（含 TF6220）— https://www.beckhoff.com/en-en/products/automation/twincat-3-redundancy/
8. 倍福中文站 EtherCAT 总览 — https://www.beckhoff.com.cn/zh-cn/products/i-o/ethercat/
9. CODESYS 官方帮助：EtherCAT 主站 Redundancy 选项与冗余 NIC 设置 — https://content.helpme-codesys.com/en/CODESYS%20EtherCAT/_ecat_edt_master_master.html
10. CODESYS Store：Redundancy SL（Store 编号 2302000040）— https://store.codesys.com/en/codesys-redundancy-sl.html
11. CODESYS 官网产品介绍页：Redundancy Toolkit（该页正文目前无法取到，站点限流 429；购买与许可的正式名称见 Store 的 CODESYS Redundancy SL 条目）— https://www.codesys.com/products/codesys-runtime/redundancy-toolkit.html
12. acontis：EC-Master 特性包总览 — https://www.acontis.com/en/ec-master-feature-packs.html
13. acontis：Cable Redundancy 特性包（FPCR）— https://www.acontis.com/en/fpcr.html
14. acontis：EC-Master V3.0（Master Redundancy、EoE 互联）— https://www.acontis.com/en/ec-master-V3.0.html
15. acontis：Features（ETG.1500 MainDevice Classes 与 Feature Pack）— https://www.acontis.com/en/features.html
16. KPA Master Redundancy（嗅探、看门狗、failover）— https://koenig-pa.de/products/ethercat/kpa-ethercat-master/kpa-ethercat-master-stack-packages/kpa-master-redundancy/
17. 中科时代：主站冗余解决方案 — https://help.sinsegye.com.cn/docs/YHao1HNg
18. KINGSTAR：缆线冗余（含耦合器后方不受保护）— https://help.kingstar.com/product_help/zh-cn/Content/Concepts/Redundancy.htm
19. IgH / EtherLab 官方手册 §4.5 Redundancy — https://docs.etherlab.org/ethercat/1.6/pdf/ethercat_doc.pdf
20. SOEM 官方源码 nicdrv.c（redundant 选项，以及与 MAC 寻址无关的注释）— https://raw.githubusercontent.com/OpenEtherCATsociety/SOEM/master/oshw/linux/nicdrv.c
21. 信捷 XSF5 产品页（“XSF 支持 Codesys 平台，可适配信捷 XSStudio 编程软件”）— https://www.xinje.com/web/productInfo/index?seriesId=277&indexGroup=0
22. TI PRU-ICSS EtherCAT 从站 ESC 寄存器表（DL Control 0x0100、DL Status 0x0110、Lost Link Counter 0x0310）— https://software-dl.ti.com/processor-industrial-sw/esd/docs/indsw/EtherCAT_Slave/PRU_ICSS_EtherCAT_Slave_Controller_Register_List.html
23. Beckhoff InfoSys：EL6090（SM 看门狗与 PDI 看门狗默认各 100 ms、输出切换到可预置状态）— https://infosys.beckhoff.com/content/1033/el6090/1036979339.html
24. Beckhoff InfoSys：CX51x0 线缆冗余（断线或网线被拔出、单个端子干扰不被拦截）— https://infosys.beckhoff.com/content/1033/cx51x0_hw/3674859659.html
25. KPA Cable Redundancy 产品页（断线、节点故障、单故障容忍、第二故障口径、通信方向恢复）— https://koenig-pa.de/products/ethercat/kpa-ethercat-master/kpa-ethercat-master-stack-packages/cable-redundancy/
26. acontis：EC-Master 产品页（主站冗余、failover 后可控制总线）— https://www.acontis.com/en/ethercat-master.html
27. acontis：EC-Master 开发者文档 — https://developer.acontis.com/ec-master
28. acontis：EC-Master 3.1 API 手册（Class B）（EC_E_REDLINEBREAK、EC_E_MASTER_RED_STATE_INACTIVE、ecatBadConnectionsDetect()、EC_T_RED_CHANGE_DESC）— https://public.acontis.com/manuals/EC-Master/3.1/html/ec-master-class-b/api.html
29. CODESYS 官方帮助《CODESYS Redundancy Configuration》总览 — https://content.helpme-codesys.com/en/CODESYS%20Redundancy%20Configuration/_rtsl_redundancy.html
30. CODESYS 帮助：Redundancy Configuration 快速入门（Getting Started，配置顺序）— https://content.helpme-codesys.com/en/CODESYS%20Redundancy%20Configuration/_rtsl_redundancy_first_step.html
31. CODESYS 帮助：Redundancy Settings → General 选项卡（IP address、Port、任务名、两个超时值）— https://content.helpme-codesys.com/en/CODESYS%20Redundancy%20Configuration/_rtsl_redundancy_reference_tab_settings_general.html
32. CODESYS 帮助：Fieldbus Settings 选项卡（EtherCAT Master NIC settings 的 4 个 MAC 字段）— https://content.helpme-codesys.com/en/CODESYS%20Redundancy%20Configuration/_rdncy_reference_settings_tab_fieldbus.html
33. CODESYS 帮助：Redundancy State 页（Active、Standby、Standalone、Simulation、Error、Unknown）— https://content.helpme-codesys.com/en/CODESYS%20Redundancy%20Configuration/_rtsl_redundancy_reference_tab_status.html
34. CODESYS 帮助：Log 页（历史冗余事件）— https://content.helpme-codesys.com/en/CODESYS%20Redundancy%20Configuration/_rtsl_redundancy_reference_tab_log.html
35. CODESYS 帮助：Registered Areas 页（AREA_INPUT 冗余区类型）— https://content.helpme-codesys.com/en/CODESYS%20Redundancy%20Configuration/_rtsl_redundancy_reference_tab_registered_areas.html
36. CODESYS 帮助：Synchronize Data（DataSyncAlways、RedundancySynchronizeData()、AREA_SYNCHRO/AREA_PASSIVE）— https://content.helpme-codesys.com/en/CODESYS%20Redundancy%20Configuration/_rtsl_redundancy_synchronize_data.html
37. CODESYS 帮助：Restrictions（DC 伺服不支持、SoftMotion 不能组合、单任务同步等关键限制）— https://content.helpme-codesys.com/en/CODESYS%20Redundancy%20Configuration/_rtsl_redundancy_restrictions.html
38. CODESYS 帮助：Use Redundant System（冗余系统使用流程）— https://content.helpme-codesys.com/en/CODESYS%20Redundancy%20Configuration/_rtsl_redundancy_use_redundant_system.html
39. CODESYS 帮助：EtherCAT 总览页（General 选项卡、EtherCAT NIC Settings、Redundancy 选项、表 2 冗余 NIC 设置）— https://content.helpme-codesys.com/en/CODESYS%20EtherCAT/_ecat_general.html
40. CODESYS Store：EtherCAT Master SL（Store 编号 2303000018）— https://store.codesys.com/en/codesys-ethercat-master-sl.html
41. CODESYS Store：Connectivity Redundancy SL（Store 编号 2302000045；只解锁 Modbus TCP Client 与 OPC UA Server 的冗余通信，与 EtherCAT 无关）— 未取得公开链接，可按 Store 编号检索
42. acontis 官方 FAQ 条目 FAQ2008（线缆冗余下从主线抓包时 WC 与 PDO 恒为 0，须从冗余线一侧抓包）— https://developer.acontis.com/ec-master（acontis Developer Center 的 EC-Master FAQ 列表页）
43. Beckhoff InfoSys《EtherCAT System Documentation》：The principle（线缆冗余原理；反向帧不被修改、断线后两帧各自折返并共同完成全部从站的数据交换）— https://infosys.beckhoff.com/content/1033/ethercatsystem/2474143371.html
44. Beckhoff InfoSys《EtherCAT System Documentation》：SyncUnits setup（WKC 由主站以 0 发出、主站内存中维护期望值）— https://infosys.beckhoff.com/content/1033/ethercatsystem/2474149131.html
45. Beckhoff InfoSys《EtherCAT System Documentation》：Default settings（WKC 诊断语义与期望值口径）— https://infosys.beckhoff.com/content/1033/ethercatsystem/2477875083.html
46. IgH EtherLab 源码 master/datagram_pair.c（pair->expected_working_counter、两帧 WKC 累加后校验、EC_WC_COMPLETE / EC_WC_INCOMPLETE / EC_WC_ZERO）— https://gitlab.com/etherlab.org/ethercat/-/raw/stable-1.6/master/datagram_pair.c
47. IgH EtherLab 源码 master/domain.c（expected_working_counter 取值、“Domain %u: Redundant link in use!” 判据）— https://gitlab.com/etherlab.org/ethercat/-/raw/stable-1.6/master/domain.c
48. Beckhoff 新闻稿《Software-based solution protects plant uptime through redundant control operation》（2022-08-23；TF1100 的同步连接、双机同程序与单台访问总线的说明）— https://www.beckhoff.com/en-en/company/press/twincat-controller-redundancy-controller-redundancy-with-standard-hardware-components-2022-08.html
49. CODESYS 帮助：Redundancy Settings → Visualization 选项卡（WebVisu 冗余连接、切换地址、端口 8080、TLS、超时）— https://content.helpme-codesys.com/en/CODESYS%20Redundancy%20Configuration/_rtsl_redundancy_reference_tab_visualization.html

### B.3 标准与论文（4 条）

1. 胡鑫明, 蒋大海, 任艳兵, 等. 双系统冗余热备 EtherCAT 主站的设计与实验[J]. 计算机技术与发展, 2024, 34(04): 1-6. DOI: 10.3969/j.issn.1673-629X.2024.04.001 — 期刊页面：http://xactad.paperonce.org/oa/DArticle.aspx?type=view&id=20240401 ；全文 PDF：http://xactad.paperonce.org/oa/pdfdow.aspx?Sid=20240401
2. 沁恒 CH440 系列数据手册（CH440G 为 4 路 2:1 低阻宽带双向模拟开关）— http://bitsavers.informatik.uni-stuttgart.de/components/wch/_dataSheets/CH440DS1.PDF
3. DL/T 701-2012《火力发电厂热工自动化术语》（“无扰切换”术语用例；所用文本来自第三方镜像，非官方发布源）— 未取得公开 URL，按标准号检索
4. 《自动化学报》2020：切换系统的无扰切换控制及其在航空发动机中的应用（“无扰切换”即 bumpless transfer）— https://aas.net.cn/cn/article/doi/10.16383/j.aas.c190007

正文中标为未找到公开依据、未找到权威来源、量级估计的条目，均指在公开资料范围内没有找到可引用的来源，不代表该说法一定错误；工程上应以厂商最新文档与现场实测为准。

## 附录 C ETG 规范编号速查表

编号与官方标题逐条取自 ETG 官方下载目录（https://www.ethercat.org/en/downloads.html），来源随文标注。

| 编号 | 官方标题 | 备注 |
|---|---|---|
| ETG.1000 | EtherCAT Specification | — |
| ETG.1003 | EtherCAT Specification Enhancement | — |
| ETG.1004 | EtherCAT Unit Specification | — |
| ETG.1005 | EtherCAT Automation Protocol (EAP) | 主站间周期性过程数据通信（Publisher/Subscriber），不是主备心跳通道（见 1.2.2） |
| ETG.1020 | EtherCAT Protocol Enhancements | — |
| ETG.1030 | EtherCAT P | — |
| ETG.1300 | EtherCAT Indicator and Labeling Specification | — |
| ETG.1500 | EtherCAT Master Classes | 主站类与 Feature Pack 的出处；其 6.1 为 FP Cable Redundancy（含 6.1.5 Redundancy with Hot Connect、6.1.6 Redundancy with DC），6.3 为 FP Hot Connect，6.5 为 FP EAP（见 1.1.6、1.1.7、1.2.2） |
| ETG.1510 | Profile for Master Diagnosis Interface | 主站诊断接口行规，与冗余无关 |
| ETG.1600 | EtherCAT Installation Guide | — |
| ETG.1700 | EtherCAT TSN Communication Profile | — |
| ETG.1800 | EtherCAT Security Profile | — |
| ETG.2000 | EtherCAT SubDevice Information (ESI) Specification incl. SCI | — |
| ETG.2010 | EtherCAT SubDevice Information Interface (SII) | — |
| ETG.2100 | EtherCAT Network Information (ENI) Specification | — |
| ETG.2200 | EtherCAT SubDevice Implementation Guide | EtherCAT 帧以 EtherType 0x88A4 识别（来源：ETG 官网《EtherCAT Technology》1.2 The EtherCAT Protocol；ETG.2200 为 SubDevice 实现指南） |
| ETG.5001 | Modular Device Profile (MDP) | — |
| ETG.5100 | Safety over EtherCAT Specification (request via email; for ETG members only) | — |
| ETG.8000 | EtherCAT Knowledge Base | — |

正文实际用到的是 ETG.1000、1005、1500（6.1、6.1.5、6.1.6、6.3）、1510、2200。ETG 官方下载目录为每个条目标注访问级别（members-yes 与 members-no），部分规范的条款全文仅对 ETG 会员开放，因此对规范的引用止于标题与章节编号层面；各条目的实际访问级别以官方目录标注为准。ETG.1500 的章节编号来自其官方 PDF 全文，该文件可公开下载。
