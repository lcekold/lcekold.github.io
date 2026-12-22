# 一、Linux系统收包流程

![Linux系统收包流程](../../../img/linux/驱动/Linux系统收包流程.png)


1. 外部数据包到达主机时，首先由网卡 eth0 接收。
2. 网卡通过 DMA（Direct Memory Access，直接内存访问）技术，将数据包拷贝到内核中的 RingBuffer（环形缓冲区）等待 CPU 处理。RingBuffer 是一种首尾相接的环形数据结构，它作为缓冲区，缓解网卡接收数据的速度快于 CPU 处理数据的速度问题。
3. 接着，网卡产生 IRQ（Interrupt Request，硬件中断），通知内核有新的数据包到达。
4. 内核调用中断处理函数，标记新数据到达。接着，唤醒 ksoftirqd 内核线程，执行软中断（SoftIRQ）处理。
5. 软中断处理中，内核调用网卡驱动的 NAPI（New API）poll 接口，从 RingBuffer 中提取数据包，并转换为 skb（Socket Buffer）格式。skb 是描述网络数据包的核心数据结构，无论是数据包的发送、接收还是转发，Linux 内核都会以 skb 的形式来处理。
6. skb 被传递到内核协议栈，在多个网络层次间处理：
    * 网络层（L3 Network layer）：根据主机中的路由表，判断数据包路由到哪一个网络接口（Network Interface）。这里的网络接口可能是稍后介绍的虚拟设备，也可能是物理网卡 eth0 接口。 
    * 传输层（L4 Transport layer）：处理网络地址转换（NAT）、连接跟踪（conntrack）等。
7. 内核协议栈处理完成后，数据包被传递到 socket 接收缓冲区。应用程序利用系统调用（如 Socket API）从缓冲区读取数据。至此，整个收包过程结束。

从上述流程可见，Linux 系统的数据包处理涉及多个网络层协议栈（如数据链路层、网络层、传输层和应用层），需要进行封包/解包操作，并频繁发生上下文切换（Context Switch）。

# 二、Netfilter网络包过滤与处理子系统


## 2.1 Netfilter概述

Netfilter是Linux 2.4 引入的一个子系统，它作为一个通用的、抽象的框架，提供一整套的hook函数的管理机制，使得诸如数据包过滤、网络地址转换(NAT)和基于协议类 型的连接跟踪成为了可能， 在 Linux 系统中发挥着至关重要的作用。它是一个强大而灵活的网络包过滤框架，为系统管理员提供了对网络数据包的精细控制。

Netfilter在网络栈的关键路径上提供了一系列钩子 (Hooks)，允许内核模块注册回调函数来检查、修改、丢弃或排队数据包。这为实现防火墙、网络地址转换 (NAT)、连接跟踪、数据包日志记录等功能提供了基础。


下图为网络数据包通过 Netfilter 时的工作流向图：

![Netfilter工作流向图](../../../img/linux/驱动/Netfilter工作流向图.png)

## 2.2 Netfilter框架


![Netfilter框架](../../../img/linux/驱动/Netfilter框架.png)

从上图我们可以看出，Netfilter 框架采用了高内聚、低耦合的模块化设计理念。主要由 Netfilter hook API、内核防火墙子模块、用户态配置工具/应用程序 3 部分组成。

### 2.2.1 Netfilter hook API：

下图为IP层Netfilter钩子的简单框图：
![Netfilter钩子简单框图](../../../img/linux/驱动/Netfilter钩子简单框图.png)

图中在网络设备上接收的网络数据包首先遍历预路由挂钩。然后进行路由决策，从而确定该数据包是否发往本地进程（例如，监听系统的服务器的套接字）或是否应转发数据包（在这种情况下，系统充当路由器）。
    
* 在第一种情况下，数据包会遍历 Input 钩子，然后被提供给本地进程。
    
* 在第二种情况下，数据包在网络设备上发送之前，先遍历 Forward 挂钩，最后遍历 Postrouting 挂钩。
    
由本地进程（例如，喜欢在网络上发送某些内容的客户端或服务器软件）生成的数据包首先遍历 Output 钩子，然后遍历 Postrouting 钩子，然后再在网络设备上发送出去。

上图主要展示的是IPV4和IPV6层的钩子函数，Netfilter在各层都有不同的钩子函数：

![Netfilter各层钩子函数](../../../img/linux/驱动/Netfilter各层钩子函数.png)

不同层有不同的钩子函数，根本原因在于：每一层协议处理数据包的流程完全不同，钩子点必须精确地放在该层流程的关键决策位置上，才能有效拦截和处理数据包。比如说EtherCAT报文并不经过IP层，那我们就不能使用iptables工具对EtherCAT报文进行过滤，而是使用桥接处的钩子点去处理它，这个时候应该使用ebtables工具。

### 2.2.2 内核防火墙子模块

Netfilter 提供了整个防火墙的框架，各个协议基于 Netfilter 框架来自己实现自己的防火墙功能。每个协议都有自己独立的表来存储自己的配置信息，他们之间完全独立的进行配置和运行。

* iptables 作为 Linux 系统中最广泛使用的防火墙工具，负责处理 IPv4 网络流量的过滤和转换。它通过五个不同的链（PREROUTING、INPUT、FORWARD、OUTPUT、POSTROUTING）拦截数据包，根据管理员设定的规则进行匹配和处理。iptables 不仅能够基于源/目标 IP、端口和协议进行过滤，还支持网络地址转换（NAT）、数据包修改（mangle）和流量控制等高级功能。在服务器、路由器和网络安全设备中，iptables 常作为第一道防线抵御网络攻击，限制未授权访问，并实现网络流量的精细控制。

* ip6tables 与 iptables 共享相似的命令语法和规则结构，但专门处理 IPv6 协议的数据包。ip6tables 理解 IPv6 的扩展头部和新特性，能够处理 IPv6 特有的安全挑战，如邻居发现协议（NDP）保护和 ICMPv6 消息过滤。在双栈网络环境中，ip6tables 与 iptables 协同工作，确保无论使用哪个版本的 IP 协议，网络安全策略都得到一致执行。

* ebtables 专注于链路层（第二层）的网络安全，处理以太网帧而非 IP 数据包。在虚拟化环境、软件定义网络和网络桥接场景中，ebtables 的作用尤为重要。它能根据 MAC 地址过滤流量，防止 MAC 地址欺骗，控制广播风暴，并实现透明防火墙功能。当 Linux 系统作为网桥使用时，ebtables 可以在数据包到达上层协议之前就进行拦截和控制，为网络提供更早期的安全防护。

* arptables 瞄准了局域网中常见的 ARP 协议安全问题。ARP 欺骗是局域网攻击的常见手段，攻击者通过发送伪造的 ARP 响应，将自己的 MAC 地址与目标 IP 关联，从而截获网络流量。arptables 允许管理员精确控制系统如何处理 ARP 请求和响应，可以设置规则只接受来自特定 MAC 地址的 ARP 包，或拒绝可疑的地址映射请求，有效防止中间人攻击和网络嗅探行为。

* nftables 代表了 Linux 网络过滤技术的新方向，旨在替代之前所有分散的 tables 工具。它引入了统一的语法和处理框架，简化了防火墙规则的管理。nftables 采用表达式引擎架构，使规则编写更加简洁直观，同时支持集合、映射和动态更新等高级特性。性能方面，nftables 减少了规则评估的开销，提高了数据包处理效率，特别是在规则数量庞大时。作为现代 Linux 系统的默认选择，nftables 正逐步接管传统工具的角色，同时保持与旧系统的兼容性。

* conntrack 是 Netfilter 框架的核心组件，负责跟踪网络连接的状态。它为 Linux 防火墙提供了"有状态"功能，使防火墙能够理解数据包在会话中的上下文。conntrack 维护一个连接表，记录每个活动连接的源地址、目标地址、端口以及协议等信息，将连接分类为新建（NEW）、已建立（ESTABLISHED）、相关（RELATED）和无效（INVALID）等状态。这种状态感知使防火墙规则更加智能，例如允许回应包通过而阻止未经请求的连接，大大提高了安全性和性能。

* nf_log 是 Netfilter 的日志子系统，负责捕获和记录网络事件。当防火墙规则指定 LOG 目标时，nf_log 会记录匹配该规则的数据包信息，包括时间戳、源/目标 IP、端口、协议类型等关键数据。这些日志对于网络故障排查、安全审计和攻击检测至关重要。nf_log 支持多种日志目标，可以将记录发送到系统日志（syslog）、内核环形缓冲区或通过 netlink 接口传递给用户空间程序，为管理员提供网络活动的完整视图。

* nf_queue 提供了内核空间和用户空间之间的通信机制，允许将数据包临时发送到用户空间进行复杂处理。这一功能对于实现高级网络应用如入侵检测系统（IDS）、深度包检测（DPI）和自定义协议分析至关重要。当数据包通过 nf_queue 发送到用户空间后，应用程序可以执行详细检查，然后决定接受、修改或丢弃该数据包。这种设计平衡了内核处理的高效性和用户空间处理的灵活性，使 Linux 能够支持复杂的网络安全解决方案。

* ulogd 是一个专门设计的用户空间守护进程，负责处理从 Netfilter 框架接收的日志信息。相比简单的系统日志记录，ulogd 提供了更多高级功能，如日志过滤、格式化和多目标输出。它支持将日志写入文本文件、SQL 数据库、PCAP 文件或通过网络发送到远程服务器。ulogd 的插件架构允许添加自定义的输入和输出模块，适应不同的日志需求。在企业环境中，ulogd 常用于网络流量分析、合规性审计和安全事件监控，为网络管理员提供丰富的数据分析能力。

### 2.2.3 用户态配置工具/应用程序

每个内核防火墙子模块（除了 Xtables）都有一个对应的用户态配置工具/应用程序。

## 2.3 iptables

### 2.3.1 iptables的概念
iptables 是 Linux 系统中一个用户态的防火墙配置工具，用于设置、查看和管理 IPv4 数据包的过滤、NAT（网络地址转换）和修改规则。它本身不执行过滤动作，而是把规则写入内核中的 Netfilter 框架，由内核在数据包流经网络协议栈时执行匹配和处理。

|组件|	角色|	位置|
|----|----|----|
|Netfilter|	内核框架，提供钩子点，执行规则	|内核态|
|iptables|	用户态工具，负责配置规则	|用户态|

iptables 通过 netlink 等机制，把用户输入的规则翻译成内核能理解的格式，注册到 Netfilter 的 IPv4 钩子点上。数据包经过钩子时，内核自动调用这些规则，决定放行、丢弃或修改。

### 2.3.2 iptables的基本结构

iptables 的规则体系由 表（Table）、链（Chain） 和 规则（Rule） 三个层级组成，它们的关系是：表包含链，链包含规则，规则定义具体的匹配条件和动作。

* 表：表决定了“要做什么类型的处理”，不同的表用于不同的目的。
* 链：链对应 Netfilter 在 IPv4 协议栈中预设的 5 个钩子点。数据包流经网络栈时，会依次经过这些链：
* 规则：规则是实际执行过滤的最小单元。一条规则由两部分组成：
    * 匹配条件：什么样的数据包符合这条规则，比如源 IP、目标端口、协议类型等。
    * 动作（Target）：匹配后怎么处理，比如放行、丢弃、跳转到其他链。

            示例：iptables -A INPUT -p tcp --dport 22 -j ACCEPT 

            -A INPUT：追加到 INPUT 链

            -p tcp：匹配 TCP 协议

            --dport 22：匹配目标端口 22

            -j ACCEPT：匹配后执行 ACCEPT（放行）

#### 2.3.2.1 表

IPTables 中有 5 种表，每种表都有不同的规则。

1. Filter Table - 这是使用 IPTables 时的默认表和主要表。 这意味着只要在应用规则时没有提及任何特定表，规则就会应用到过滤表。 顾名思义，过滤表的作用是决定是否允许数据包到达目的地或拒绝其请求。
2. NAT（网络地址转换）- 顾名思义，该表允许用户决定网络地址的转换。 该表的作用是决定是否修改以及如何修改数据包地址的源地址和目标地址。
3. Mangle Table - 该表允许我们修改数据包的 IP 头。 例如，可以通过调整 TTL 来延长或缩短数据包所能承受的网络跳数。 同样，也可以根据自己的偏好修改其他 IP 标头。
4. RAW Table - 该表的主要用途是跟踪连接，因为它提供了一种标记数据包的机制，可将数据包视为正在进行的会话的一部分。
5. Security Table - 使用安全表，用户可以对网络数据包应用内部 SELinux 安全上下文标记。

在大多数使用情况下，表的最后两种类型（RAW 和 Security Table）并没有太多作用，只有前三个选项才被视为主表。

#### 2.3.2.2 链

它们在我们可以应用规则的网络路由点上发挥作用。 在 IPTables 表中，有 5 种类型的链。

并非每种类型的链都适用于每种类型的表。

1. Pre-routing - 任何传入数据包进入网络堆栈后都会应用此链，甚至在做出任何有关数据包最终目的地的路由决定之前，此链就已开始处理。
2. Input 链 - 这是数据包进入网络堆栈的节点。
3. Forward 链 - 数据包通过系统转发的节点。
4. Output 链 - 输出链应用于通过系统转发并流出的数据包。
5. Post-routing - 这与前路由链完全相反，一旦做出路由决定，就会应用到转发或发出的数据包上。

#### 2.3.2.3 规则
Rules 只是用户操纵网络流量的一组或单个命令。 一旦每条链开始运行，数据包将根据定义的规则进行检查。

如果某条规则不满足条件，则跳至下一条规则；如果满足条件，则根据目标值指定下一条规则。

每条规则都有两个组件：匹配组件 和 目标组件。
1. 匹配组件 - 它们是定义规则的不同条件，可按协议、IP 地址、端口地址、接口和标头进行匹配。
2. 目标组件 - 这是一旦条件满足就会触发的操作。

## 2.4 ebtables

### 2.4.1 ebtables的概念
ebtables 是 Linux 系统中用于配置以太网桥接防火墙的用户态工具。它和 iptables 功能类似，但工作层级和操作对象不同：iptables 处理 IP 数据包，而 ebtables 直接处理以太网帧（MAC 层）。

ebtables 的全称是 Ethernet Bridge Tables（以太网桥表）。它的设计初衷是为了给 Linux 网桥提供链路层（L2）的过滤能力，这是 iptables 无法做到的。

Linux网桥的意思就是一个Linux主机上不止有一个网口，通过软件把这几个网口“绑”在一起，形成一个虚拟交换机。从网口 A 收到的帧，如果目的 MAC 在网口 B 那边，内核就会把帧从网口 B 转发出去。

由于ebtables 的规则（尤其是 FORWARD 链）是挂载在 Linux 桥接协议族的钩子上的。所以它的生效前提是：

1. 主机上创建了 Linux 网桥（br0）。
2. 网口被加入到这个网桥中。
3. 数据帧流经网桥的转发路径（FORWARD 链）。


|对比项|	iptables|	ebtables|
|----|----|----|
工作层级|	网络层（L3）和传输层（L4）	|数据链路层（L2）
操作对象	|IP 数据包|	以太网帧
匹配依据	|IP 地址、TCP/UDP 端口	|MAC 地址、以太网类型（EtherType）
核心应用场景|	路由防火墙、NAT	|网桥过滤、VLAN 控制

### 2.4.2 ebtables的基本结构

ebtables 的规则体系由 表（Table）、链（Chain）和规则（Rule）组成。

表（Table） 按功能分类，主要有三个：

* filter：默认表，用于过滤帧。

* nat：用于 MAC 地址转换。

* broute：用于决定帧是桥接还是路由（实现 brouter 功能）。

链（Chain） 是数据帧流经的关卡，对应桥接代码中的钩子点。filter 表包含三个内置链：

* INPUT：目的 MAC 是网桥本机的帧。

* FORWARD：需要被网桥转发的帧。

* OUTPUT：本机产生或经过路由的帧。

规则（Rule） 定义具体的匹配条件和动作（Target），如 ACCEPT（放行）、DROP（丢弃）等。

    如果要使用ebtables丢弃所有EtherCAT帧可以输入如下的命令：

    ebtables -A FORWARD -p 0x88A4 -j DROP

    部分	    含义
    ebtables	以太网桥防火墙配置工具，工作在数据链路层（L2）
    -A FORWARD	追加（Append） 一条规则到 FORWARD 链
    -p 0x88A4	匹配 协议类型（EtherType） 为 0x88A4 的帧，即 EtherCAT 帧
    -j DROP	    匹配后执行 DROP 动作：直接丢弃，不回复

## 2.5 nftables

### 2.5.1 nftables的概念
nftables 是 Linux 内核 Netfilter 框架的新一代用户态配置工具，用来替代老旧的 iptables、ip6tables、arptables 和 ebtables。它把原来分散在多个工具里的功能统一到一个命令行工具中，支持更灵活的规则匹配、更好的性能和原子化规则更新。

|组件	|角色|	位置|
|----|----|----|
|Netfilter|	内核框架，提供钩子点，执行规则|	内核态
nf_tables	|Netfilter 中负责 nftables 的内核子系统|	内核态
nftables / nft|	用户态工具，配置规则	|用户态

nft 命令把用户写的规则翻译成内核能理解的格式，通过 netlink 写入内核的 nf_tables 子系统，由 Netfilter 在数据包流经钩子时执行。

### 2.5.2 nftables的特点

nftables 最大的特点之一是支持多个协议家族，每个家族对应不同的网络层次：

|家族|	工作层次|	替代的工具|	典型用途|
|----|----|----|----|
|ip|	IPv4 层|	iptables|	IPv4 防火墙、NAT|
ip6|	IPv6 层	|ip6tables|	IPv6 防火墙|
inet|	IPv4 + IPv6|	iptables + ip6tables|	同时管理两种 IP
arp|	ARP 层	|arptables|	ARP 过滤
bridge	|桥接层|	ebtables|	网桥二层过滤
netdev|	网卡 ingress/egress|	无直接替代	|直接过滤任意以太网帧，不依赖桥接

如果要实现对Ethercat报文的过滤，那么netdev是最有用的，它直接挂在网卡的接收（ingress）和发送（egress）路径上，可以按 EtherType 匹配并丢弃 EtherCAT 帧，完全不影响其他协议，也不需要创建 Linux 网桥。

### 2.5.3 nftables的基本结构

nftables 的规则体系和 iptables 类似，但更统一：

* 表（Table）：规则的容器，归属于某个协议家族。
* 链（Chain）：挂在钩子上的规则集合，可以指定类型（filter、route、nat）和钩子（ingress、egress、prerouting 等）。
* 规则（Rule）：匹配条件 + 动作。

        示例：在 netdev 家族中丢弃出站 EtherCAT 帧

        # 1. 创建 netdev 家族的表
        nft add table netdev filter

        # 2. 创建 egress 链，挂到网卡发送钩子上
        nft add chain netdev filter egress { type filter hook egress priority 0 \; }

        # 3. 添加规则：匹配 EtherType 0x88A4 并丢弃
        nft add rule netdev filter egress ether type 0x88a4 drop

        这条规则的含义：

        netdev filter：表名。

        egress：链名，挂在发送方向。

        ether type 0x88a4：匹配以太网帧头中的 EtherType 字段。

        drop：丢弃。

# 三、Traffic Control网络流控子系统
## 3.1 Traffic Control概念

TC（Traffic Control）是 Linux 内核中的网络流量控制框架，位于网络设备驱动层之上、协议栈之下。它在数据包的 发送路径（Egress）和接收路径（Ingress） 上提供了一个可编程的包处理管线，用于实现：

*   流量整形（Shaping）：限制发送速率，平滑突发流量
*   流量 policing：对超过速率限制的包进行丢弃或标记
*   包分类（Classification）：根据包头字段（五元组、mark、接口等）将包分类到不同的流
*   队列调度（Scheduling）：决定哪个包先被发送，实现 QoS 优先级
*   包标记/修改（Marking/Editing）：修改包头字段（DSCP、VLAN tag 等）
*   包重定向（Redirect）：将包转发到其他设备
*   包丢弃（Dropping）：基于策略丢弃数据包

Traffic Control与Netfilter对比：

|对比维度|	Traffic Control (tc)|	Netfilter|
|----|----|----|
|核心目的|	流量控制、队列调度、限速、优先级	|包过滤、防火墙、NAT、连接跟踪|
工作位置|	网卡的发送队列（egress）和接收队列（ingress）|	协议栈的多个钩子点（L2~L4）
层次	|主要在数据链路层（L2）的队列上|	支持 IPv4、IPv6、ARP、Bridge、Netdev 等多个协议族
核心对象|	qdisc（队列规则）、class（类别）、filter（过滤器）|	table（表）、chain（链）、rule（规则）
能否丢弃包	|能（filter + action drop）|	能（核心功能）
能否限速/整形	|核心功能	|不支持
能否做 NAT	|不支持|	核心功能
内核依赖|	QoS 子系统（NET_SCH_*、NET_CLS_*）|	Netfilter 框架（CONFIG_NETFILTER）
用户态工具	|tc（iproute2 包）|	iptables、nftables、ebtables 等



其实总的来看，Traffic Control能够实现的功能比Netfilter要多得多。
## 3.2 Traffic Control核心组成

Traffic Control 的规则体系由三个核心对象组成。

### 3.2.1 qdisc（Queueing Discipline，排队规则）

qdisc 是网卡发送队列的管理策略。每个网口都有一个默认的 qdisc（通常是 pfifo_fast）。当内核要向网卡发送数据包时，包先进入 qdisc 队列，由 qdisc 决定何时交给网卡驱动。

qdisc 分为两类：

* 无类 qdisc（Classless）：不能包含子类别，只能对整条队列做统一处理。

    * pfifo：最简单的先进先出队列。
    * pfifo_fast：Linux 默认 qdisc，有三个优先级波段（band），按 TOS 字段分类。
    * sfq（Stochastic Fairness Queueing）：随机公平队列，让多个流轮流发送。
    * tbf（Token Bucket Filter）：令牌桶过滤器，用于限速。
    * netem：网络仿真，用于模拟延迟、丢包、乱序。

* 有类 qdisc（Classful）：可以包含子类别（class），每个类别可以有自己的 qdisc，形成层次结构。

    * htb（Hierarchical Token Bucket）：层次化令牌桶，最常用的限速工具。
    * cbq（Class-Based Queueing）：基于类别的队列。
    * prio：优先级队列，可以绑定多个子 qdisc。
    * drr（Deficit Round Robin）：赤字轮询调度。
    * qfq（Quick Fair Queueing）：快速公平队列。

* 特殊 qdisc：

    * ingress：接收方向的 qdisc，用于在数据包进入协议栈之前进行过滤。
    * clsact：同时支持 ingress 和 egress 两个方向的过滤，是较新的、推荐的方案。

### 3.2.2  class（类别）
class 只存在于有类 qdisc 中，用于把流量划分成不同类别。每个 class 可以：

* 有自己的队列和调度策略。
* 有自己的速率限制。
* 包含子 class，形成树形结构。
* 绑定自己的 qdisc。

例如，用 htb 创建一个根 class，然后为不同业务创建子 class，分别限制带宽。

### 3.2.3 filter（过滤器）
filter 决定一个数据包应该被分配到哪个 class，或者直接执行某个动作（如丢弃）。filter 挂在 qdisc 或 class 上。

常见的 filter 类型：
* u32：按数据包头部字段匹配，如 EtherType、IP 地址、端口。
* flower：更灵活的匹配，支持更多协议字段。
* basic：基于 meta 信息的匹配。
* fw：根据防火墙标记（fwmark）匹配。
* bpf：用 BPF 程序匹配。

filter 匹配后可以执行的动作（action）：
* drop：丢弃数据包。
* mirror：镜像到其他网口。
* redirect：重定向到其他网口。
* police：限速。
* gate：控制发送时机。
* csum：校验和修正。

## 3.3 发送路径与接收路径
发送方向（Egress）

    应用程序
        ↓
    TCP/IP 协议栈
        ↓
    qdisc（网卡的发送队列）
        ↓
    filter 分类 → class 调度 → 决定何时发送
        ↓
    网卡驱动
        ↓
    物理链路

发送方向是 Traffic Control 的主战场。所有从协议栈下来的包，都要经过网卡的 qdisc 排队。

    接收方向（Ingress）

    物理链路
        ↓
    网卡驱动
        ↓
    ingress qdisc（接收方向的过滤点）
        ↓
    filter 匹配 → action（drop / accept）
        ↓
    协议栈

接收方向的 Traffic Control 能力较弱。传统上只有 ingress qdisc，它不能排队，只能做简单的过滤和丢弃。较新的 clsact 同时支持 ingress 和 egress，是推荐的方案

## 3.4 示例

假设想限制 ECAT0 网口的 EtherCAT 报文发送，用 u32 匹配 EtherType 0x88A4 并丢弃：
```sh
# 1. 创建 clsact qdisc（同时支持 ingress 和 egress）
tc qdisc add dev ECAT0 clsact

# 2. 添加 egress filter：匹配 EtherType 0x88A4，丢弃
tc filter add dev ECAT0 egress protocol all u32 \
    match u16 0x88a4 0xffff at 12 \
    action drop
```

逐步解释:
* qdisc add dev ECAT0 clsact：在 ECAT0 上创建 clsact qdisc，提供 ingress 和 egress 两个挂载点。
* filter add dev ECAT0 egress：在 egress 方向添加过滤器。
* protocol all：匹配所有协议。
* u32 match u16 0x88a4 0xffff at 12：从帧偏移量 12 开始，匹配 2 字节的 EtherType 字段，值为 0x88a4，掩码 0xffff。
* action drop：匹配后丢弃。

如果要限速而不是丢弃：

```bash
tc filter add dev ECAT0 egress protocol all u32 \
    match u16 0x88a4 0xffff at 12 \
    action police rate 10mbit burst 10k drop
```

这条规则将 EtherCAT 报文限制在 10 Mbps，超过的包丢弃。