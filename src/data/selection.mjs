/* 仅维护评审稿中的精选笔记。普通笔记的标题、摘要和地址由构建器生成。 */
export const selection = [
  {
    "slug": "ethercat-redundancy",
    "source": "blog/工控/EtherCAT/冗余/EtherCAT冗余很详细版.md",
    "title": "EtherCAT 冗余方案",
    "summary": "一根网线断开，哪些从站还能通信？",
    "lead": "一根网线断开，哪些从站还能通信？试着断开下图中的网线，对照两种接线方式，看看线缆冗余如何改变报文的路径。"
  },
  {
    "slug": "freertos-mutex",
    "source": "blog/嵌入式与硬件/FreeRTOS/例程/06-FreeRtos互斥量（优先级继承）例程.md",
    "title": "FreeRTOS 互斥量与优先级继承",
    "summary": "高优先级任务为什么要等低优先级任务？",
    "lead": "任务 A 调用 xSemaphoreTake 等待互斥量，任务 C 持有这把锁。此时中优先级的任务 B 开始运行，谁会先得到处理器？"
  },
  {
    "slug": "bootloader-app",
    "source": "blog/嵌入式与硬件/Bootloader与固件升级/Bootloader+APP固件升级原理.md",
    "title": "Bootloader + APP 固件升级原理",
    "summary": "从接收固件到写入存储，再到启动应用。"
  },
  {
    "slug": "mqtt-publish-subscribe",
    "source": "blog/嵌入式与硬件/通信协议/MQTT/02-MQTT发布#订阅模式介绍.md",
    "title": "MQTT 发布与订阅模式",
    "summary": "消息从发布者出发，如何到达正确的订阅者？"
  },
  {
    "slug": "linux-realtime",
    "source": "blog/Linux/多任务与实时控制/Linux下解耦通信与实时控制.md",
    "title": "Linux 下解耦通信与实时控制",
    "summary": "如何避免阻塞式 recv() 拖慢控制任务？"
  },
  {
    "slug": "ethercat-diagnosis",
    "source": "blog/工控/EtherCAT/Ethercat问题诊断.md",
    "title": "EtherCAT 从站掉线，先查哪里？",
    "summary": "从设备树状态、诊断记录查到任务配置。"
  },
  {
    "slug": "ethercat-wireshark",
    "source": "blog/工控/EtherCAT/WireShark抓包教程.md",
    "title": "用 Wireshark 读懂 EtherCAT 报文",
    "summary": "从显示过滤器开始，关联相邻的帧与报文详情。"
  },
  {
    "slug": "ethercat-intro",
    "source": "blog/工控/EtherCAT/Ethercat概述.md",
    "title": "初识 EtherCAT 与从站",
    "summary": "从主站、从站和一次通信过程开始。"
  },
  {
    "slug": "freertos-queue",
    "source": "blog/嵌入式与硬件/FreeRTOS/例程/03-FreeRtos队列的使用.md",
    "title": "FreeRTOS 队列的使用",
    "summary": "任务之间怎样传递数据，谁在等待消息？"
  },
  {
    "slug": "freertos-task",
    "source": "blog/嵌入式与硬件/FreeRTOS/例程/01-例程1--基础任务创建.md",
    "title": "FreeRTOS 基础任务创建",
    "summary": "从任务入口、栈空间和优先级理解例程。"
  },
  {
    "slug": "c-stack",
    "source": "blog/编程语言/C/内存详解/11-栈（Stack）是什么？栈溢出又是怎么回事？.md",
    "title": "函数调用与栈溢出",
    "summary": "从局部变量的生存期理解栈的容量限制。"
  },
  {
    "slug": "array-linked-list",
    "source": "blog/计算机基础/数据结构与算法/02-数组实现单链表.md",
    "title": "用数组实现单链表",
    "summary": "两个数组分别保存节点值与后继索引。"
  },
  {
    "slug": "docker-images",
    "source": "blog/工具/开发环境/Docker/01-Docker的基本概念 镜像、容器和仓库.md",
    "title": "Docker 镜像、容器和仓库",
    "summary": "从镜像分层理解容器如何运行。"
  },
  {
    "slug": "wechat-page-lifecycle",
    "source": "blog/前端/微信小程序/08-onShow和onLoad的不同.md",
    "title": "小程序的 onLoad 和 onShow",
    "summary": "页面第一次加载与再次显示时，分别调用什么？"
  },
  {
    "slug": "opencv-perspective",
    "source": "blog/视觉/OpenCV/语法/05-图像变形（透视变换）.md",
    "title": "OpenCV 四点透视变换",
    "summary": "从四组对应点计算变换，检查输出画面。"
  },
  {
    "slug": "can-transceiver",
    "source": "blog/嵌入式与硬件/通信协议/CAN通信/CAN总线为什么要使用收发器？.md",
    "title": "CAN 总线为什么要使用收发器？",
    "summary": "从控制器逻辑信号到总线差分信号。"
  }
];

/* 移动文章时记录 [旧相对路径, 新相对路径]，旧地址与旧书签继续可用。 */
export const moved = [];
