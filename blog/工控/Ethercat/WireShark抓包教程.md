（主要是针对EtherCAT的抓包分析）

# 一、WireShark示例包抓包

## 1.1、首先先看WireShark的主界面（报文列表区）

<img src="https://cdn.jsdelivr.net/gh/lcekold/lcekold.github.io/img/ethercat/wiresharp1.jpg" alt="WireShark主界面">

* 看时间戳 (Time)：观察报文发送的时间间隔。如果是周期性的报文，间隔是否稳定（比如每 1ms 一次）？如果有突变，说明主站可能发生了丢包或调度延迟。
* 看源和目的 (Source/Destination)：判断通信双方是谁（主站 MAC 还是从站 MAC，广播还是单播）。
* 看协议 (Protocol)：确认 Wireshark 是否成功解析。比如你的图里显示 ECAT，说明解析成功。
* 看简要信息 (Info)：这是最直观的栏目。它会直接告诉你命令类型（如 BRD、LWR、LRW）、数据长度（Len）以及工作计数器（Wc）。

## 1.2、学会使用显示过滤器

<img src="https://cdn.jsdelivr.net/gh/lcekold/lcekold.github.io/img/ethercat/wiresharp2.jpg" alt="WireShark显示过滤器">

动辄几十万个包，不可能全看。使用显示过滤器（顶部的输入框，背景通常是浅绿色）可以筛选所关心的报文。

* 过滤协议：输入 ecat。
* 过滤命令：输入 ecat.cmd == 0x0c（只看 LRW），或者 ecat.cmd == 0x0b（只看 LWR）。
* 过滤地址：输入 ecat.adp == 0x1（只看针对1号从站的通信）。
* 过滤异常：输入 ecat.wkc == 0（只看工作计数器为0的报文，快速定位哪里通信断了）。

技巧：在报文列表里选中某一条报文，右键点击 -> Apply as Filter（作为过滤器应用） -> Selected，Wireshark 会自动生成过滤语句。

## 1.3、选中某条报文，看报文详情区

<img src="https://cdn.jsdelivr.net/gh/lcekold/lcekold.github.io/img/ethercat/wiresharp3.jpg" alt="WireShark报文详情区">

这里遵循 TCP/IP 或工业协议的分层模型，从上往下依次是：

1. 物理层/数据链路层（Frame, Ethernet II）：看 MAC 地址、帧长度、是否有填充（Pad）。
2. 网络层（IP）：EtherCAT 通常不经过 IP 层，是直接跑在以太网上的，所以这里经常没有。
3. 传输层/应用层（EtherCAT frame header, EtherCAT datagram）：这是你的重点。
    * 展开 EtherCAT frame header：看总帧长和类型。
    * 展开 EtherCAT datagram(s)：看每个子报文的结构。
    * 必看字段：命令（Cmd）、长度（Len）、地址（Adp/Ado/Addr）、数据（Data）、工作计数器（Working Cnt）。
    * 如果看到 Data 字段里的十六进制数据，对比一下你的设备手册（比如伺服的控制字、状态字映射表），就能知道 01 代表什么含义。

## 1.4、看多个报文间的关联和对比

比如看报文间周期时间差

看报文的命令状态机是否在推进

看报文的工作计数器是否在递增

等等能够佐证报文正确的逻辑链路

# 二、实际抓包

## 2.1 设备连接方式

针对不同的情况一般有以下三种抓包方式：

* 普通PC机或可以运行wireshark软件的工业电脑作为EtherCAT主站，这种情况下抓包非常容易，直接在电脑上运行wireshark软件抓包即可。

![抓包方式1](../../../img/ethercat/wireshark/抓包方式1.jpeg)

使用PLC或其它无法直接运行wireshark软件的专用控制器作为主站，这种情况下一般有两种抓包方式：
* 一种是使用专用的抓包硬件

![抓包方式2](../../../img/ethercat/wireshark/抓包方式2.jpeg)

* 另外一种方法是加入一个交换机和一台普通电脑，在电脑上运行wireshark软件抓包

![抓包方式3](../../../img/ethercat/wireshark/抓包方式3.jpeg)

这里选择第三种方式，PLC的通讯口和交换机相连、Ethercat从站的IN口也与交换机相连，工控机的网口也与交换机相连接。

同时EtherCAT主站需要配置为广播模式

![配置为广播模式](../../../img/ethercat/notes/配置为广播模式.png)

同时需要将EtherCAT NIC中用于EtherCAT通信的物理网口MAC地址 选择为与交换机相连接的那个网口地址，因为报文虽然设置为了广播发送，但是报文从谁那里发出来的，最后又要交给谁都是需要指定PLC上的网口MAC地址的

![配置主站NIC](../../../img/ethercat/wireshark/配置主站NIC.png)


这里需要注意的是如果要使用XS Studio进行操作则要将工控机的网口与PLC配置为同一网段，否则XS Studio会扫描不出EtherCAT主站。但是ECAT报文还是可以收到的，不配置为同一网段仅仅只是XS Studio中连接不到PLC主机，但是如果此前的主站设备为广播模式，那么由于报文是广播的形式因此依然可以在wireshark中抓到EtherCAT报文。


## 2.2 使用WireShark进行抓包
首先，在CODESYS中，“不登录设备”并不代表PLC运行时或EtherCAT主站协议栈没有在工作。因为只要设备通电，里面的Runtime就会自动启动，并自动运行上次下载进去的程序。

另外一方面只要 CODESYS 的 Runtime 或 Gateway 服务在电脑或设备后台运行，EtherCAT 主站栈（Master Stack）就会被激活。主站任务一旦启动，就会按照设定的周期（如 1ms）雷打不动地发送报文，这与 IDE 是否“在线”无关。

打开WireShark选择工控机对应的网口，然后可以查看这个网口接收到的所有报文

在选择过滤器中输入ecat，这里只查看Ethercat报文

![成功抓包到EtherCAT报文](../../../img/ethercat/wireshark/成功抓包到EtherCAT报文.png)

图中的这个报文显示中：

1. 以太网层（Ethernet II）

    * 源 MAC 地址：b8:a7:5e:26:d7:79（OUI 前缀 WuxiXinjieEl 属于无锡信捷电气的设备，说明主站 PLC的型号）。

    * 目的 MAC 地址：ff:ff:ff:ff:ff:ff（广播地址，所有从站都会收到这个报文）。

    * 协议类型：0x88a4，标准 EtherCAT 以太网类型。

2. EtherCAT 数据报（包含 2 个命令）

* 第一个子报文（BWR）：

    * Cmd: 'BWR' (8)：广播写（Broadcast Write）指令。

    * Adp 0x0：使用自动增量地址 0（通常用于初始化阶段，或向所有从站广播）。

    * Ado 0x101：写入偏移地址 0x101。

    * Len: 1：写入 1 字节数据。

    * Data: 00：写入的数据值为 00。

    * Working Cnt: 0（工作计数器为0）：这是核心异常点。正常写入成功后，WKC 应该等于处理该指令的从站数量。

* 第二个子报文（NOP）：

    * Cmd: 'NOP' (0)：空操作。

    * Len: 23：填充 23 字节的 00。

    * 作用：以太网帧最小长度为 64 字节（不包含 FCS）。第一条指令只用了很少的字节，加上 EtherCAT 头部后不足 64 字节，因此用 NOP 指令和全 0 数据填充到 64 字节，以满足物理层要求。

其他EtherCAT报文也是基本同样的看法

这里列出EtherCAT所具有的通信命令进行参考：

![EtherCAT 命令与寻址方式](../../../img/ethercat/notes/Cmd寻址方式.png)

## 2.3 主站和从站通讯不正常的现象
如果主站和从站通讯不正常，那么主站会一直进行初始化扫描（寻找从站），但是由于没有任何从站响应，导致主站一直发送APRD, BWR, BRD, BWR命令报文，且报文长度均为64字节，同时所有报文的Working Cnt全为0。

![主站和从站通讯不正常](../../../img/ethercat/wireshark/主站和从站通讯不正常.png)

这是 EtherCAT 主站状态机的启动/恢复机制。当主站上电或检测到从站掉线时，它会进入 INIT 状态，不断发送这些初始化指令（读取状态、写配置、读取配置），试图发现从站并把它们引导进 OP（运行）状态。
因为从站一直不回复（WKC=0），主站的引导过程无法完成，于是就会无限循环一直发。

## 2.4 主站和从站通讯正常的现象

若EtherCAT主站与从站通讯正常，那么应该可以看到报文正在进行周期性过程数据（PDO）交换和分布式时钟（DC）同步，且所有子报文的Working Cnt应该都大于0

![主站和从站通讯正常](../../../img/ethercat/wireshark/主站和从站通讯正常.png)

可以看到 'LRW'、'LRD'、'ARMW'等命令报文且长度变成100多字节
