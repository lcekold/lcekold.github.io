export const origin = 'https://lcekold.github.io';
export const bioLines = ['我在这里记录固件开发、实时系统', '和工业通信中的问题与解法。'];
export const profile = {
  name: 'lcekold',
  role: '嵌入式软件工程师',
  intro: bioLines.join(''),
  github: 'https://github.com/lcekold',
};

export const topics = [
  {
    "slug": "ethercat",
    "title": "EtherCAT",
    "label": "工业通信",
    "summary": "先读懂主从站怎样通信，再用抓包和诊断记录寻找故障。最后，回到线缆断开时的那条路径。",
    "art": "net",
    "steps": [
      "入门",
      "抓包",
      "排障",
      "冗余"
    ],
    "notes": [
      "ethercat-intro",
      "ethercat-wireshark",
      "ethercat-diagnosis",
      "ethercat-redundancy"
    ]
  },
  {
    "slug": "freertos",
    "title": "FreeRTOS",
    "label": "实时系统",
    "summary": "从创建第一个任务开始，沿着队列、资源共享和互斥量理解调度。",
    "art": "pulse",
    "steps": [
      "创建任务",
      "传递消息",
      "共享资源"
    ],
    "notes": [
      "freertos-task",
      "freertos-queue",
      "freertos-mutex"
    ]
  },
  {
    "slug": "firmware",
    "title": "固件与存储",
    "label": "嵌入式软件",
    "summary": "从函数栈和存储区开始，看看应用如何在单片机上启动和升级。",
    "art": "chip",
    "steps": [
      "内存",
      "启动"
    ],
    "notes": [
      "c-stack",
      "bootloader-app"
    ]
  }
];

export const directions = [
  {icon: 'globe', title: '工业通信', links: [
    ['EtherCAT', '/topics/ethercat/'], ['CAN', '/notes/can-transceiver/'],
    ['MQTT', '/notes/mqtt-publish-subscribe/'],
  ]},
  {icon: 'terminal', title: '实时系统', links: [
    ['FreeRTOS', '/topics/freertos/'], ['Linux', '/notes/linux-realtime/'],
    ['任务队列', '/notes/freertos-queue/'],
  ]},
  {icon: 'chip', title: '固件开发', links: [
    ['Bootloader', '/notes/bootloader-app/'], ['C 语言', '/notes/c-stack/'],
    ['存储', '/topics/firmware/'],
  ]},
];

export const captions = [
  {
    "label": "设备示意",
    "alt": "主站通过两个端口连接三台从站的示意图",
    "intro": "一根网线断开后，哪些从站还能通信？对照三张接线图，看看第二个网口怎样让主站重新访问断点另一侧的设备。"
  },
  {
    "label": "线型接线",
    "alt": "从主站网口依次连接 I/O 卡与电机设备",
    "intro": "蓝线从主站出发，依次经过 I/O 卡和电机设备。末端的设备没有接回主站，所有从站共用这一条路径。"
  },
  {
    "label": "单点断线",
    "alt": "第一张与第二张 I/O 卡之间的网线断开，后续设备不可达",
    "intro": "红叉标出了两张 I/O 卡之间的断点。主站仍能访问第一张 I/O 卡，断点之后的设备失去通信。"
  },
  {
    "label": "冗余接线",
    "alt": "末端设备回接主站第二个网口，新增线路以绿色标出",
    "intro": "绿色网线把末端设备接回主站第二个网口。主站配置线缆冗余后，环内发生单点断线，主站仍能从两侧访问从站。"
  }
];
