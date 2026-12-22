# 一、tc

## 1.1 tc是什么
tc命令是Linux系统中的一个网络管理工具，用于配置和管理网络流量控制。它可以用来限制网络带宽、延迟、丢包等，以及实现QoS（Quality of Service）等功能。

其核心功能包括：

* 限速（Shaping）：控制数据包发送速率，避免带宽滥用。
* 调度（Scheduling）：决定数据包的发送顺序（如优先发送关键业务）。
* 丢包（Dropping）：在拥塞时按策略丢弃低优先级数据包。
* 分类（Classifying）：将数据包划分到不同“类”，实现差异化处理。

## 1.2 tc的核心组件

tc一共有三个核心组件：

* Qdisc（排队规则）：挂载在网卡上的流量控制器。分为无类（Classless，如 tbf、fq_codel、clsact）和有类（Classful，如 htb、prio）。
* Class（类）：仅存在于有类 qdisc 中。用于划分带宽，支持父子嵌套，子类可以借用父类的空闲带宽。
* Filter（过滤器）：挂载在 qdisc 或 class 上，根据 IP、端口等规则将数据包映射到特定的 class。

他们的结构可以看作下图：

    网卡 (eth0)
    └── qdisc (root / 1:)  <-- 总闸
        ├── class (1:1)   <-- 默认通道
        ├── class (1:10)  <-- 限速通道
        └── filter        <-- 分拣规则：匹配到 192.168.1.2 就扔进 1:10



# 二、Qdisc

## 2.1 qdisc核心概念

Qdisc（Queueing Discipline，排队规则） 是 TC 的核心组件，本质是内核中的一个“队列管理模块”。当网络接口无法即时发送所有数据包（如带宽不足或拥塞）时，qdisc 负责将数据包暂存并按规则调度发送。每个网络接口（如 eth0）在出口方向（egress）必须关联一个 qdisc（默认存在），而入站方向（ingress）需手动配置。

### 2.1.1 句柄（Handle）与父节点（Parent）

qdisc 和类（class）通过 句柄（Handle） 唯一标识，格式为 主编号:次编号（如 1:0、1:10）：

* 主编号（Major）：用于标识 qdisc 或类的“组”，范围 1-4294967295。
* 次编号（Minor）：用于标识组内的具体 qdisc 或类，范围 0-4294967295（0 通常表示“根”）。

父节点（Parent） 表示 qdisc/类的从属关系，例如：

* parent 1:0 表示从属主句柄为 1: 的根 qdisc。
* parent 1:10 表示从属编号为 1:10 的类。

### 2.1.2 无类 qdisc 与有类 qdisc

qdisc 分为两类：

* 无类 qdisc（Classless）：功能简单，无法创建子“类”，直接管理所有数据包。（比如整体限速、简单排队、丢弃、或者纯粹做过滤动作）

    它内部又细分出几个子类型：

    1. 纯排队/调度类

        * pfifo / bfifo：最简单的先进先出队列。pfifo 按包数算，bfifo 按字节算。
        * pfifo_fast：Linux 的传统默认 qdisc。有 3 个优先级队列（基于 TOS 字段），高优先级队列优先发送。
        * sfq（Stochastic Fairness Queueing）：随机公平队列。把流量哈希成多个队列，轮流发送，防止某个大流量饿死小流量。
        * fq_codel：现代 Linux（如 Ubuntu、CentOS 7+）的新默认 qdisc。结合了公平队列和 CoDel 算法，专门解决“缓冲膨胀（Bufferbloat）”问题，降低延迟。
        * fq：公平队列，常用在需要精确控制发送时间的场景（比如配合 eBPF 实现限速）。

    2. 整体限速/整形类

        * tbf（Token Bucket Filter）：令牌桶过滤器。只能整体限速，不能给不同 IP 分配不同带宽。常用于简单粗暴地限制网卡总带宽。

    3. 纯分类/动作类

        * ingress：老式的入站 qdisc。功能极弱，通常只能挂一个过滤器。
        * clsact：现代的双向“无队列” qdisc。不排队、不缓存，专门作为 eBPF 或 tc filter 的挂载点。它完全不限速。所以使用clsact能做的就是过滤、丢包、镜像、重定向，但是完全无法实现限速、带宽保障、流量整形。


* 有类 qdisc（Classful）：这类 qdisc 可以包含子类（Class），形成树状结构。父类可以限制总带宽，子类可以分配保证带宽，并借用父类的空闲带宽。这是实现复杂限速的核心。

    1. htb（Hierarchical Token Bucket）—— 最常用

        * 支持树状分层，支持 rate（保证带宽）和 ceil（最高借用带宽）。你之前配置的 1:1 和 1:10 就是典型的 HTB 结构。
        * 适用场景：按 IP、按端口、按部门分配不同的带宽。

    2. cbq（Class Based Queueing）—— 老古董

        * 早期的复杂限速算法，配置极其繁琐，计算开销大。现在基本被 htb 替代，很少使用。

    3. hfsc（Hierarchical Fair Service Curve）—— 高精度

        * 比 htb 更精确，能同时保证带宽和延迟（比如保证语音流量低延迟）。配置非常复杂，通常用于运营商级别。

    4. prio（Priority）—— 简单优先级

        * 只是简单地把流量分成几个优先级队列（类似 pfifo_fast），不提供带宽保证，只提供“优先发送”。

    5. drr（Deficit Round Robin）—— 轮询

        * 公平轮询各个子类，适合多用户公平共享带宽。

### 2.1.3 队列调度逻辑

qdisc 的核心逻辑是“入队”和“出队”：

* 入队（Enqueue）：数据包到达接口时，若无法立即发送，由 qdisc 暂存（入队）。
* 出队（Dequeue）：接口空闲时，qdisc 按规则选择数据包发送（出队）。

不同 qdisc 的调度策略差异体现在出队逻辑上，例如 pfifo_fast 按优先级出队，sfq 按流哈希随机调度以保证公平性。

## 2.2 tc qdisc命令

tc qdisc命令用于配置队列规则，即网络流量的调度策略。

一条完整的 tc qdisc 命令的通用结构如下：

    tc qdisc <操作> dev <网卡名> <挂载点> [handle <句柄>] <qdisc类型> [qdisc类型参数]

### 2.2.1 操作（Operation）
指定对 qdisc 执行的动作：

* add：添加一个新的 qdisc。
* del：删除一个 qdisc。
* replace：替换现有的 qdisc。
* change：修改现有 qdisc 的参数。
* show：查看现有的 qdisc。

### 2.2.2 设备（dev）

指定要操作的网卡名称，例如 eth0、enp6s0。

    dev eth0

### 2.2.3 挂载点（Parent / Root / Ingress / Clsact）
决定这个 qdisc 挂载在网卡的哪个位置，以及它的父节点是谁：

* root：挂载在网卡的根节点（出站方向）。大多数限速 qdisc 使用这个。
* ingress：挂载在入站方向（老式，功能受限）。
* clsact：挂载在双向无队列分类点（现代，用于 eBPF 和 filter）。
* parent <句柄>：挂载在另一个 qdisc 或 class 下面，作为子节点。例如 parent 1:1

### 2.2.4 句柄（handle）

为这个 qdisc 分配一个唯一的标识符，格式为 主编号:次编号。通常只写主编号和一个冒号，例如 handle 1:。
* 如果省略，内核会自动分配。
* 对于 root qdisc，通常需要手动指定，以便后续的 class 和 filter 引用（如 handle 1:）。
* 对于 clsact 和 ingress，内核会自动分配 ffff:，通常不需要手动指定。

### 2.2.5 Qdisc 类型

指定使用哪种排队规则，例如：

* htb：分层令牌桶，用于复杂限速。
* tbf：令牌桶过滤器，用于整体限速。
* fq_codel：公平队列，用于降低延迟。
* netem：网络模拟，用于模拟延迟、丢包。
* clsact：无队列分类器，用于挂载 filter 和 eBPF。
* pfifo_fast：传统默认队列。

### 2.2.6 Qdisc 类型参数

每种 qdisc 类型都有自己特定的参数。例如：
* htb 需要 default <classid>。
* tbf 需要 rate <速率>、burst <突发量>、latency <延迟>。
* netem 需要 delay <时间>、loss <百分比>。

## 2.3 示例
示例1：添加HTB根qdisc

    tc qdisc add dev eth0 root handle 1: htb default 1

示例 2：添加 TBF 限速 qdisc

    tc qdisc add dev eth0 root tbf rate 1mbit burst 32kbit latency 400ms

示例 3：添加 clsact qdisc

    tc qdisc add dev eth0 clsact

示例 4：添加 netem 模拟延迟

    tc qdisc add dev eth0 root netem delay 100ms loss 5%

示例 5：删除根 qdisc

    tc qdisc del dev eth0 root

示例 6：查看 qdisc

    tc qdisc show dev eth0

例如，以下命令将创建一个htb队列规则，限制eth0接口的带宽为1Mbps：

    tc qdisc add dev eth0 root handle 1: htb default 1

    tc class add dev eth0 parent 1: classid 1:1 htb rate 1mbit

注意事项：
1. root 和 parent 互斥：一个 qdisc 要么挂载在 root，要么挂载在 parent 下，不能同时指定。
2. ingress 和 clsact 是特殊挂载点：它们直接跟在 dev <网卡名> 后面，不需要写 root 或 parent。
3. 句柄格式：必须是 <数字>: 或 <数字>:<数字>，冒号不能省略。
4. 参数顺序：handle 必须放在 qdisc 类型之前，类型参数必须放在类型之后。

# 三、Class

## 3.1 tc class命令

tc class命令用于配置类别规则，即对不同的流量进行分类和限制。每个类别规则都有一个唯一的classid，可以用来标识该规则。常用的限制参数有以下几种：

* rate：限制带宽速率。
* ceil：限制带宽峰值速率。
* burst：限制突发流量大小。
* cburst：限制类别突发流量大小。

一条完整的 tc class 命令的通用结构如下：

    tc class <操作> dev <网卡名> parent <父句柄> classid <类句柄> <分类算法类型> [类型参数]

### 3.1.1 操作（Operation）

指定对 class 执行的动作：

* add：添加一个新的 class。
* del：删除一个 class。
* change：修改现有 class 的参数（注意：不能修改类型和父节点）。
* replace：替换现有的 class。
* show：查看现有的 class。

### 3.1.2 设备（dev）

指定要操作的网卡名称，例如 eth0、enp6s0。

    dev eth0

### 3.1.3 父句柄（parent）
指定这个 class 挂载在哪个 qdisc 或哪个父 class 下面。这是 tc class 的必填项。
* 如果挂在根 qdisc 下，通常是 parent 1:（对应 handle 1: 的 qdisc）。
* 如果挂在另一个 class 下，则是 parent 1:1（对应 classid 1:1 的父类）。

### 3.1.4 类句柄（classid）

为这个 class 分配一个唯一的标识符，格式为 主编号:次编号。必须与父 qdisc 的主编号保持一致。

    classid 1:10

* 如果父 qdisc 是 1:，那么 class 的 classid 必须是 1:x。
* 同一个 qdisc 下的多个 class，主编号相同，次编号必须唯一。

### 3.1.5 分类算法类型

指定这个 class 使用哪种排队规则，通常必须与父 qdisc 的类型一致，例如：
htb：分层令牌桶。

* cbq：基于类的队列（已过时）。
* hfsc：分层公平服务曲线。
* prio：优先级队列。
* drr：差额轮询。
* fq_codel：公平队列（较新版本内核支持将其作为 class）。
* 注意：并非所有 qdisc 都支持 class。无类 qdisc（如 tbf、fq_codel、clsact）下不能添加 class。

### 3.1.6 类型参数

每种分类算法都有自己特定的参数。以最常用的 htb 为例：

* rate <速率>：保证带宽（必填）。
* ceil <速率>：最高带宽（可选，默认等于 rate）。
* burst <字节数>：令牌桶突发量（可选）。
* cburst <字节数>：ceil 的令牌桶突发量（可选）。
* quantum <字节数>：量子大小（可选）。
* prio <数字>：优先级（可选，数字越小优先级越高）。

## 3.2 示例

示例1： 添加HTB父类

    tc class add dev eth0 parent 1: classid 1:1 htb rate 10mbit

示例2： 添加HTB子类

    tc class add dev eth0 parent 1:1 classid 1:10 htb rate 1mbit ceil 5mbit burst 15k

示例3： 添加PRIO类

    tc class add dev eth0 parent 1: classid 1:1 prio

示例4： 删除一个类

    tc class del dev eth0 classid 1:10

示例5： 查看类

    tc class show dev eth0

例如，以下命令将创建一个类别规则，将IP地址为192.168.1.2的流量限制为500Kbps：

    tc class add dev eth0 parent 1:1 classid 1:10 htb rate 500kbit ceil 1mbit

    tc filter add dev eth0 protocol ip parent 1:0 prio 1 u32 match ip dst 192.168.1.2 flowid 1:10

注意事项：

1. 必须有父节点：tc class 不能独立存在，必须挂在有类 qdisc（如 htb）下。如果网卡上还没有根 qdisc，需要先执行 tc qdisc add dev eth0 root handle 1: htb。
2. 主编号必须一致：parent 和 classid 的冒号前数字必须相同（如 parent 1:1 和 classid 1:10 中的 1）。
3. rate 是必填项：对于 htb 类型，必须指定 rate，否则会报错。
4. ceil 默认等于 rate：如果不指定 ceil，子类无法借用父类的空闲带宽。如需借用，必须显式指定 ceil。
5. classid 不能冲突：在同一个 qdisc 下，不能有两个相同的 classid。
6. 删除父类会级联删除子类：删除 1:1 会同时把挂在其下的 1:10 等子类一起删除。


# 四、filter

## 4.1 tc filter命令
tc filter命令用于配置过滤规则，即根据不同的条件过滤流量并将其分配到不同的类别中。filter不能凭空存在，它必须挂载在一个qdisc上。常用的过滤条件有以下几种：

* protocol：协议类型。
* src/dst：源/目的IP地址。
* sport/dport：源/目的端口号。
* match：匹配特定的数据包。

一条完整的tc filter命令结构如下：

    tc filter add dev <网卡> <方向> protocol <协议> prio <优先级> <分类器> <匹配参数> [action <动作>]

### 4.1.1 操作（Operation）

指定对 filter 执行的动作：

* add：添加一个新的 filter。
* del：删除一个 filter。
* change：修改现有 filter 的参数。
* replace：替换现有的 filter。
* show：查看现有的 filter。

### 4.1.2 设备（dev）
指定要操作的网卡名称，例如 eth0、enp6s0。

    dev eth0

### 4.1.3 挂载点或方向（Parent / Ingress / Egress）

决定这个 filter 挂载在哪个 qdisc 或 class 上。这是 tc filter 的必填项，有三种写法：

* parent <句柄>：挂载在某个 qdisc 或 class 下。例如 parent 1:（根 qdisc）或 parent 1:1（某个父类）。通常用于有类 qdisc（如 htb）。
* ingress：挂载在 clsact 或 ingress qdisc 的入站方向。
* egress：挂载在 clsact qdisc 的出站方向。

        parent 1:
        # 或
        ingress
        # 或
        egress

### 4.1.4 协议（protocol）

指定要匹配的协议类型，通常是可选项，默认为 ip。

* protocol ip：IPv4 协议。
* protocol ipv6：IPv6 协议。
* protocol all：所有协议。
* protocol arp：ARP 协议。

    protocol ip

### 4.1.5 优先级（prio）
指定 filter 的匹配顺序，数字越小越先匹配。这是可选项，默认为 1。

* 如果有多个 filter，prio 决定了它们的执行顺序。一旦某个 filter 匹配成功并执行了 action drop，后续 filter 不再生效。

    prio 1

### 4.1.6 分类器类型（Classifier）

指定使用哪种匹配引擎。这是 tc filter 的核心，必填项。

* u32：基于二进制偏移量匹配，功能最全但语法晦涩。
* flower：基于逻辑字段匹配，语法直观，现代首选。
* bpf：挂载 eBPF 程序，极其灵活。
* fw：配合 iptables 的 MARK 使用。
* basic：基于哈希表匹配。
* route：基于路由表匹配。

        u32
        # 或
        flower
        # 或
        bpf

### 4.1.7 匹配参数（Match Parameters）

每种分类器都有自己特定的匹配语法，用于描述“匹配什么包”。

* u32 示例：match ip src 192.168.1.2、match ip dport 80 0xffff。
* flower 示例：src_ip 192.168.1.2、dst_port 80。
* bpf 示例：da obj my_program.o sec classifier。

    match ip dst 192.168.1.2

### 4.1.8 目标与动作（Flowid / Action）

匹配成功后，数据包的去向。这是可选项，但如果不写，filter 匹配后不会做任何事。

* flowid <目标类句柄>：将数据包送入指定的 class 去排队限速。例如 flowid 1:10。
* action <动作>：对数据包执行动作。常见动作包括：
    * action drop：丢弃数据包。
    * action pass：放行数据包。
    * action mirred egress redirect dev eth1：重定向到另一张网卡。
    * action mirred egress mirror dev eth1：镜像到另一张网卡。
    * 可以同时指定多个 action，用逗号分隔。

            flowid 1:10
            # 或
            action drop


例如，以下命令将创建一个过滤规则，将源IP地址为192.168.1.2的流量分配到类别1:10中：

    tc filter add dev eth0 protocol ip parent 1:0 prio 1 u32 match ip src 192.168.1.2 flowid 1:1 ： 在 eth0 网卡上，将所有“源 IP 地址是 192.168.1.2”的出站流量单独抓出来，扔进 1:10 这个分类里，从而限制它的发送速度（保证 500kbit，最高借用至 1Mbit）。


## 4.2 filter与action

* filter：只负责“分类”。它根据 u32、flower、bpf 等规则匹配数据包。匹配后，它有两个去向：

    1. 指向某个 class（flowid 1:10），让数据包进入队列接受限速或调度。
    2. 执行一个或多个 action（action drop、action pass、action mirred 等）。
* action：是独立的内核模块（act_drop、act_gact、act_mirred、act_bpf 等）。filter 只是触发它们的入口。
* action drop：内核直接丢弃数据包，不进入协议栈，也不进入队列。


# 五、命令组合

理解 tc 命令的组合，核心在于把握它们之间的父子依赖关系。qdisc 是顶层容器，class 是内部的分支，filter 是挂在节点上的分拣规则。数据包按照 qdisc -> class -> filter 的路径被处理。

下面通过三个实际场景，直接给出命令组合的示例和解析。

## 5.1 场景一：按目的 IP 分配不同带宽（最经典的 HTB 组合）

目标：限制 eth0 网卡出站总带宽为 100Mbit，发往 192.168.1.100 的流量保证 10Mbit、最高借用 50Mbit，其余流量保证 5Mbit。

命令组合与执行顺序：

```bash
# 1. 创建根 qdisc (HTB)，句柄为 1:
tc qdisc add dev eth0 root handle 1: htb default 20

# 2. 创建父类 1:1，作为总带宽限制
tc class add dev eth0 parent 1: classid 1:1 htb rate 100mbit

# 3. 创建子类 1:10，用于 192.168.1.100 的流量
tc class add dev eth0 parent 1:1 classid 1:10 htb rate 10mbit ceil 50mbit

# 4. 创建子类 1:20，作为默认流量通道
tc class add dev eth0 parent 1:1 classid 1:20 htb rate 5mbit ceil 100mbit

# 5. 添加 filter，匹配目的 IP 并导向对应的子类
tc filter add dev eth0 parent 1: protocol ip prio 1 u32 match ip dst 192.168.1.100 flowid 1:10
```

## 5.2 场景二：入站流量限速（clsact + ifb + HTB 组合）

目标：限制 eth0 入站下载速度不超过 10Mbit。

背景：由于 root qdisc 只能控制出站，入站限速必须借助 ifb 虚拟网卡。clsact 负责将入站流量重定向到 ifb，然后在 ifb 上做 HTB 限速。

命令组合与执行顺序：

```bash
# 1. 加载 ifb 模块并启动虚拟网卡
modprobe ifb
ip link set ifb0 up

# 2. 在 eth0 上创建 clsact qdisc (用于重定向入站流量)
tc qdisc add dev eth0 clsact

# 3. 添加 filter，将所有入站流量重定向到 ifb0
tc filter add dev eth0 ingress protocol ip flower action mirred egress redirect dev ifb0

# 4. 在 ifb0 上创建 HTB 根 qdisc
tc qdisc add dev ifb0 root handle 1: htb default 10

# 5. 在 ifb0 上创建类并进行限速
tc class add dev ifb0 parent 1: classid 1:1 htb rate 10mbit
tc class add dev ifb0 parent 1:1 classid 1:10 htb rate 10mbit ceil 10mbit
```

## 5.3 场景三：在 HTB 树中直接丢包（filter + action drop）

目标：在总带宽 100Mbit 的 HTB 树中，直接丢弃目的端口为 6881（BT 下载）的出站流量，其他流量正常分配。

命令组合与执行顺序：

```bash
# 1. 创建根 qdisc
tc qdisc add dev eth0 root handle 1: htb default 10

# 2. 创建父类和默认子类
tc class add dev eth0 parent 1: classid 1:1 htb rate 100mbit
tc class add dev eth0 parent 1:1 classid 1:10 htb rate 100mbit

# 3. 添加 filter，匹配目的端口 6881 并直接丢弃
tc filter add dev eth0 parent 1: protocol ip prio 1 u32 match ip dport 6881 0xffff action drop

# 4. 添加 filter，将其他流量导向默认类 (可选，因为 default 10 已经指定了默认类)
tc filter add dev eth0 parent 1: protocol ip prio 2 u32 match ip dst 0.0.0.0/0 flowid 1:10
```




# 五、 tc monitor命令
tc monitor命令用于实时监控网络流量和队列状态。可以使用以下命令启动tc monitor：

    tc -s monitor 