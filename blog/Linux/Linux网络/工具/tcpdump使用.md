# 一、tcpdump的作用

tcpdump用于命令行中对网络进行抓包

# 二、tcpdump的语法结构

标准格式如下：

tcpdump [参数] [过滤表达式]

* 参数：控制抓包行为（接口、输出方式、数量等）
* 过滤表达式：控制抓什么（指定协议/IP/端口/方向等）

# 三、tcpdump常用参数

![tcpdump常用参数](../../../../img/linux/网络/tcpdump常用参数.png)

组合用法：

tcpdump -i enp6s0 -s 0 -c 100 -w test.pcap:在 enp6s0 网口上抓取 100 个完整的数据包，并保存到当前目录下的 test.pcap 文件里。

![抓包示例1](../../../../img/linux/网络/抓包示例1.png)
 
tcpdump -i enp6s0 -nn -l: 在 enp6s0 网口上实时抓包，并把结果直接打印到终端；IP 和端口都显示成数字，不解析成主机名或服务名；输出采用行缓冲，方便配合管道实时处理。

![抓包示例2](../../../../img/linux/网络/抓包示例2.png)

tcpdump -r test.pcap -nn -X:从抓包文件 test.pcap 中读取数据包进行离线分析；显示时 IP 和端口都用数字表示；每个包除了显示摘要信息，还额外打印包内容的十六进制和 ASCII 形式。

![抓包示例3](../../../../img/linux/网络/抓包示例3.png)

# 四、使用tcpdump进行过滤

tcpdump 最强大的地方在于其过滤表达式

## 4.1 基本语法结构

[协议] [方向] [对象]

举个例子：

tcpdump -i enp2s0 src host 192.168.6.9 and dst port 56744

抓“源地址为 192.168.6.9 且目的端口是 4228 的包”。

![抓包过滤1](../../../../img/linux/网络/抓包过滤1.png)

## 4.2 常用过滤表达式梳理：

### 4.2.1 IP 地址相关过滤
    tcpdump -i eth0 -nn host 192.168.1.10            # 源或目的地址是它
    tcpdump -i eth0 -nn src host 192.168.1.10        # 源地址是它
    tcpdump -i eth0 -nn dst host 192.168.1.10        # 目的地址是它
### 4.2.2. 端口相关过滤
    tcpdump -i eth0 -nn port 80                      # 抓 HTTP 流量
    tcpdump -i eth0 -nn src port 53                  # DNS 响应
    tcpdump -i eth0 -nn dst port 22                  # SSH 登录请求
### 4.2.3. 协议类型过滤
    tcpdump -i eth0 -nn tcp                          # 抓 TCP 协议（比如网页、SSH）
    tcpdump -i eth0 -nn udp                          # 抓 UDP 协议（比如 DNS、DHCP）
    tcpdump -i eth0 -nn icmp                         # ping 包
    tcpdump -i eth0 -nn arp                          # ARP 包，排查网关、IP冲突
### 4.2.4. 组合过滤（逻辑运算）
    tcpdump -i eth0 -nn host 192.168.1.10 and port 443
    tcpdump -i eth0 -nn src 192.168.1.10 and dst port 80
    tcpdump -i eth0 -nn not port 22
    tcpdump -i eth0 -nn 'tcp and dst port 3306 and not src net 192.168.1.0/24'  # 只抓“不是内网发起的 MySQL 请求”

