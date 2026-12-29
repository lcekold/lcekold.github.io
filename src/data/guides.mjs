/* 每步依次记录显示文字、目录下的相对文件名（不含 .md）和正文小节原名。 */
const ethercatBook = '工业以太网现场总线EtherCAT驱动程序设计及应用/';
const ethercatProtocol = ethercatBook + '第2章 EtherCAT协议';
const ethercatController = ethercatBook + '第3章 EtherCAT从站控制芯片';
const ethercatHardware = ethercatBook + '第4章 EtherCAT硬件设计';
const ethercatMaster = ethercatBook + '第6章 EtherCAT主站驱动程序';
const ethercatSlave = ethercatBook + '第7章 从站驱动程序';

const taskStates = '基本语法/08-任务优先级与任务状态';
const queueExamples = '例程/03-FreeRtos队列的使用';

const bootSequence = 'Bootloader+APP固件升级原理';
const dualSlot = 'Bootloader速通';

const uart = 'HAL库/03-串口通信';
const adc = 'HAL库/14-ADC模拟数字转换';

const deviceTree = '驱动与内核/linux设备树';
const kernelModules = '驱动与内核/可加载内核模块.ko';
const realtimeIo = '多任务与实时控制/Linux下解耦通信与实时控制';

const dynamicMemory = '内存详解/16-C语言动态内存分配';
const danglingPointers = '内存详解/18-C语言野指针以及非法内存操作';

const cppModules = '12-C++多文件编程/';
const cppFiles = '11-C++文件操作/';
const cppHeaders = cppModules + '06-读完本文，你就能彻底明白C++多文件编程！';
const fileStreams = cppFiles + '文件操作总结';
const binaryFiles = cppFiles + '07-C++ read()和write()读写二进制文件（超级详细）';

const ethernetOverview = 'Ethernet与EthernetIP概述';
const ethernetIpSetup = 'EthernetIP如何去使用';

export const guidePlans = [
  {
    directory: '工控/EtherCAT',
    title: 'EtherCAT',
    icon: 'network',
    routes: [
      ['快速入门', [
        ['系统概述', ethercatBook + '第1章 概述', '1.2 EtherCAT 协议概述'],
        ['帧结构', ethercatProtocol, '2.2 EtherCAT 数据帧结构'],
        ['状态机', ethercatProtocol, '2.6 状态机和通信初始化'],
        ['伺服控制', ethercatBook + '第5章 EtherCAT伺服驱动器控制应用协议', '5.1.4 应用层行规'],
      ]],
      ['硬件设计', [
        ['物理接口', ethercatController, '3.2.2 物理通信接口'],
        ['PHY 选型', ethercatHardware, '4.1 从站 PHY 器件选择'],
        ['从站接线', ethercatHardware, '4.2.1 ET1100 的接线'],
        ['配置电路', ethercatHardware, '4.2.2 ET1100 配置电路'],
      ]],
      ['主站开发', [
        ['逻辑寻址', ethercatProtocol, '2.3.3 逻辑寻址和 FMMU'],
        ['配置从站', ethercatMaster, '6.4.3 配置从站设备对象'],
        ['切换状态', ethercatMaster, '6.4.4 状态机运行：StateMachine()'],
        ['周期收发', ethercatMaster, '6.5.2 周期性运行控制'],
      ]],
      ['从站开发', [
        ['过程数据', ethercatProtocol, '2.5.1 周期性过程数据通信'],
        ['同步管理', ethercatController, '3.5 存储同步管理（SyncManager，SM）'],
        ['状态切换', ethercatSlave, '7.6 从站状态机的处理'],
        ['周期交换', ethercatSlave, '7.4 从站周期性数据的处理'],
      ]],
    ],
    questions: [
      ['从站掉线，先看哪里？', 'Ethercat问题诊断', '一、看设备树状态'],
      ['WKC 低于预期，可能是什么原因？', ethercatProtocol, '工作计数器 WKC（Working Counter）'],
      ['冗余线缆断开后，数据帧怎样折返？', '冗余/EtherCAT冗余很详细版', '（3）断线时：断点两侧的端口折返'],
    ],
  },
  {
    directory: '嵌入式与硬件/FreeRTOS',
    title: 'FreeRTOS',
    icon: 'pulse',
    routes: [
      ['周期调度', [
        ['创建任务', '例程/01-例程1--基础任务创建', '2.1 主函数'],
        ['任务状态', taskStates, '三、任务状态'],
        ['调度策略', '基本语法/10-调度算法', '1.2 配置调度算法'],
        ['周期延时', '基本语法/11-Delay函数', '一、两个Delay函数'],
      ]],
      ['通信与互斥', [
        ['同步机制', '基本语法/12-同步与互斥', '三、各类方法的对比'],
        ['队列传值', '基本语法/13-队列', '1.2 传输数据的两种方法'],
        ['队列集', queueExamples, '队列集例程'],
        ['互斥量', '例程/06-FreeRtos互斥量（优先级继承）例程', '代码解析'],
      ]],
    ],
    questions: [
      ['去掉延时后，低优先级任务为何不运行？', taskStates, '3.1 阻塞状态（Blocked）'],
      ['等待温度数据时，如何及时响应按键？', queueExamples, '场景描述'],
      ['持锁任务的优先级为何突然升高？', '基本语法/16-互斥量', '三、示例： 优先级继承'],
    ],
  },
  {
    directory: '嵌入式与硬件/Bootloader与固件升级',
    title: 'Bootloader',
    icon: 'chip',
    routes: [
      ['启动与跳转', [
        ['引导流程', bootSequence, '四、什么是Bootloader？'],
        ['硬件初始化', bootSequence, '2. 最小化硬件初始化：只做必要的事'],
        ['升级判断', bootSequence, '3. 做出决策：是启动旧程序，还是准备升级？'],
        ['跳转代码', '01-最简单的BootLoader实现', '最简单的BootLoader实现'],
      ]],
      ['A/B 升级', [
        ['活动分区', dualSlot, '本文讨论的是标准 A/B 双分区 OTA'],
        ['升级分工', dualSlot, 'Bootloader 和 Application 各自负责什么'],
        ['启动确认', dualSlot, '第 3 阶段：新固件试运行并确认'],
        ['回滚条件', dualSlot, 'Bootloader 常见判断逻辑'],
      ]],
    ],
    questions: [
      ['A/B 升级断电后，旧固件还能启动吗？', dualSlot, '为什么 A/B 双分区不怕升级失败'],
      ['跳转 APP 前，栈指针和向量表怎么设？', bootSequence, '4. 跳转到应用程序：交出控制权'],
      ['双启动分区和下载暂存区有何区别？', dualSlot, '一个容易混淆的点'],
    ],
  },
  {
    directory: '嵌入式与硬件/STM32',
    title: 'STM32',
    icon: 'bolt',
    routes: [
      ['HAL 串口', [
        ['收发函数', uart, '2.3 串口通信常用函数'],
        ['配置中断', uart, '2.4 串口中断模式配置'],
        ['接收回调', 'HAL库/00-STM32HAL库使用指南', '4.3 Callback函数'],
        ['环形缓冲区', 'HAL库/17-串口循环缓冲区', '二、解决办法'],
      ]],
      ['ADC 采集', [
        ['采样转换', adc, '1.3 使用ADC的步骤'],
        ['测量电压', adc, '二、代码示例：ADC测量电位器电压值'],
        ['多路扫描', 'HAL库/15-ADC多通道采集', '一、ADC多通道采集原理'],
        ['定时触发', '技巧/04-ADC高效采集方案', 'ADC规则组 + DMA双缓冲 + 定时器更新触发'],
      ]],
    ],
    questions: [
      ['串口接收中断为什么只触发一次？', uart, '四、相关注意事项'],
      ['CubeMX 提示 ADC 超频怎么办？', adc, '2.1.2 打开串口'],
      ['怎样查出谁改写了全局变量？', '技巧/05-Keil5调试方法', '2.3.1Watch内的另一种用法，访问断点'],
    ],
  },
  {
    directory: 'Linux',
    title: 'Linux',
    icon: 'terminal',
    routes: [
      ['驱动开发', [
        ['驱动源码', '驱动与内核/Linux内核源码目录结构', '3. 设备驱动与外部扩展'],
        ['设备树', deviceTree, '三、内核和设备树是如何分工配合的？'],
        ['内核模块', kernelModules, '一、.ko 后缀文件是什么'],
        ['加载模块', kernelModules, '三、什么是insmod'],
      ]],
      ['实时控制', [
        ['阻塞 I/O', realtimeIo, '二、阻塞式I/O处理'],
        ['非阻塞 I/O', realtimeIo, '3.1 什么是非阻塞I/O'],
        ['多路复用', realtimeIo, '4.2 采用非阻塞I/O + epoll'],
        ['实时内核', '驱动与内核/PREEMPT_RT', '1.2、PREEMPT_RT 的四大核心改造机制'],
      ]],
    ],
    questions: [
      ['内核模块加载失败，在哪看日志？', kernelModules, '四、什么是dmesg'],
      ['驱动如何匹配设备树节点？', deviceTree, '1. 代码里哪里指明了“去哪里找动作”？—— of_match_table 匹配表'],
      ['非阻塞收包为何仍占用大量 CPU？', realtimeIo, '3.2 忙轮询'],
    ],
  },
  {
    directory: '编程语言/C',
    title: 'C 语言',
    icon: 'code',
    routes: [
      ['内存管理', [
        ['栈与堆', dynamicMemory, '栈和堆的区别'],
        ['函数栈帧', '内存详解/12-一个函数在栈上到底是怎样的', '栈帧/活动记录'],
        ['分配释放', dynamicMemory, '动态内存分配函数'],
        ['野指针', danglingPointers, '规避野指针'],
      ]],
      ['指针与数组', [
        ['认识地址', '指针详解/01-彻底理解指针的概念', '一切都是地址'],
        ['解引用', '指针详解/02-C语言指针变量的定义和使用', '通过指针变量取得数据'],
        ['传递数组', '指针详解/07-C语言指针变量作为函数参数', '用数组作函数参数'],
        ['二维数组', '指针详解/15-C语言二维数组指针（指向二维数组的指针）详解', '指针数组和二维数组指针的区别'],
      ]],
    ],
    questions: [
      ['数组传参后，sizeof 算的是什么？', '指针详解/12-数组在什么时候会转换为指针', '数组作函数参数'],
      ['free 会自动把指针置空吗？', danglingPointers, '指向释放掉的内存'],
      ['*p++ 和 (*p)++ 各自改了什么？', '指针详解/04-C语言数组指针（指向数组的指针）详解', '关于数组指针的谜题'],
    ],
  },
  {
    directory: '编程语言/C++',
    title: 'C++',
    icon: 'braces',
    routes: [
      ['多文件编程', [
        ['头文件', cppHeaders, 'C++头文件内应该写什么'],
        ['重复包含', cppModules + '02-C++如何防止头文件被重复引入（3种方法）？', '1) 使用宏定义避免重复引入'],
        ['共享常量', cppModules + '04-C++ const常量在多文件编程中的3种用法', '2) 借助extern先声明再定义const常量'],
        ['编译链接', cppModules + '05-用g++命令执行C++多文件项目', 'g++命令执行C++项目'],
      ]],
      ['文件读写', [
        ['打开模式', cppFiles + '03-C++open打开文件（含打开模式一览表）', '1.使用 open 函数打开文件'],
        ['按行读取', fileStreams, 'C++ getline()：从文件中读取一行字符串'],
        ['二进制写', binaryFiles, 'C++ ostream::write()方法写文件'],
        ['二进制读', binaryFiles, 'C++ istream::read()方法读文件'],
      ]],
    ],
    questions: [
      ['打开文件写入时，原内容为何被清空？', fileStreams, 'ios::in和ios::out'],
      ['头文件里能直接定义内联函数吗？', cppHeaders, '2) 头文件中可以定义内联函数'],
      ['文本模式下换行符为什么变了？', cppFiles + '04-文件的文本打开方式和二进制打开方式有什么区别', '两种打开方式的区别'],
    ],
  },
  {
    directory: '工控/工业以太网/EtherNetIP',
    title: 'EtherNet/IP',
    icon: 'globe',
    routes: [
      ['协议入门', [
        ['以太网', ethernetOverview, '1.1 Ethernet是如何工作的？'],
        ['协议分层', ethernetOverview, '1.3 Ethernet和Ethernet/IP的关系'],
        ['设备角色', ethernetIpSetup, '二、搞懂两个角色：Scanner（主站）和 Adapter（从站）'],
        ['消息类型', ethernetIpSetup, '四、两种消息怎么用？'],
      ]],
      ['伺服接入', [
        ['接线配网', ethernetIpSetup, '3.1 接线 + 配 IP'],
        ['导入 EDS', ethernetIpSetup, '3.2 导入 EDS 文件'],
        ['连接参数', ethernetIpSetup, '3.4 设置连接参数'],
        ['映射变量', ethernetIpSetup, '3.5 分配变量并下载运行'],
      ]],
    ],
    questions: [
      ['设备已连接，为什么读出的数据不对？', ethernetIpSetup, '六、常见问题排查'],
      ['速度给定和反馈分别走哪个方向？', ethernetIpSetup, '五、打通后如何读写数据？'],
      ['两台设备如何共用一个传感器的数据？', ethernetOverview, '2.1 Ethernet/IP是如何工作的？'],
    ],
  },
];
