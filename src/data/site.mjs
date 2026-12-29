import {browseUrl} from '../components/library/catalog.mjs';

export const origin = 'https://lcekold.github.io';
export const bioLines = ['我在这里记录固件开发、实时系统', '和工业通信中的问题与解法。'];
export const profile = {
  name: 'lcekold',
  role: '嵌入式软件工程师',
  intro: bioLines.join(''),
  github: 'https://github.com/lcekold',
};

export const directions = [
  {icon: 'globe', title: '工业通信', links: [
    ['EtherCAT', browseUrl('工控/EtherCAT')], ['CAN', '/notes/can-transceiver/'],
    ['MQTT', '/notes/mqtt-publish-subscribe/'],
  ]},
  {icon: 'terminal', title: '实时系统', links: [
    ['FreeRTOS', browseUrl('嵌入式与硬件/FreeRTOS')], ['Linux', browseUrl('Linux')],
    ['任务队列', '/notes/freertos-queue/'],
  ]},
  {icon: 'chip', title: '固件开发', links: [
    ['Bootloader', browseUrl('嵌入式与硬件/Bootloader与固件升级')], ['C 语言', browseUrl('编程语言/C')],
    ['STM32', browseUrl('嵌入式与硬件/STM32')],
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
