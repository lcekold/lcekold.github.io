参考：https://blog.csdn.net/zhandouhu/category_9455918.html?fromshare=blogcolumn&sharetype=blogcolumn&sharerId=9455918&sharerefer=PC&sharesource=icekold&sharefrom=from_link 延华电子EtherCAT

# 一、Ethercat从站硬件分析

## 1.1 EtherCAT从站控制芯片
 EtherCAT从站控制芯片ESC是实现EtherCAT数据链路层协议的核心，它处理EtherCAT数据帧，并提供数据接口。从站控制器通常都有一个内部的DPRAM，并提供存取这些应用内存的接口范围：

 * （1）串行SPI（串行外围接口）：主要用于数量较小的过程数据设备，如模拟量I/O模块、传感器、编码器和简单驱动等。该接口通常使用8位微控制器，如MCU芯片STM8/32、DSP等。

 * （2）8/16位微控制器并行接口与带有DPRAM接口的传统现场总线控制器接口相对应，尤其适用于数据量较大的复杂设备。

* （3）32位并行I/O接口不仅可以连接多达32位数字输入/输出，而且也适用于简单的传感器或执行器的32位数据操作。这类设备无需主机CPU。

ESC由德倍福自动化有限公司提供，包括ASIC芯片和IP -Core。倍福提供的ASIC专用芯片有ET1100和ET1200。

![倍福ASIC芯片](../../../img/ethercat/notes/倍福ASIC芯片.png)

也有多家制造商根据倍福提供的IP-Core，通过价格低廉的FPGA，也可实现从站控制器的功能，包括MicroChip的LAN9252、英飞凌XMC4800芯片、亚信ASIX AX58100。

目前使用最多的还是ET1100和LAN9252，ET1100相对而言价格较贵，且无内置PHY；但其FMMU、SyncMagager、RAM性能都优于LAN9252。在初始学习，不考虑成本情况下，选择ET1100作为倍福公司的EtherCAT从站控制芯片，毕竟EtherCAT是倍福提出的，且主站TwinCAT也是倍福公司的，兼容性会更好。当然不同方案的整体思路是一致的，学习好一种ESC方案后，切换到另外一种ESC芯片还是很方便的。

## 1.2 ET1100芯片介绍

ET1100芯片是倍福公司推出的EtherCAT从站控制器专用芯片。它最多支持4个数据收发端口，每个端口都可以处于打开或者闭合状态。每个ET1100芯片有8个现场总线管理单元（FMMU通道）、8个同步管理单元（SM通道）、4K控制寄存器、8K过程数据存储器和64位的分布时钟。ET1100能够直接作为32位数字量输入输出站点，或者通过过程数据接口与微处理器连接，组成具有复杂功能的从站设备。ET1100的结构图如图所示。

![ET1100芯片](../../../img/ethercat/notes/ET1100芯片.png)

ET1100芯片有一些特定的引脚可以复用为配置引脚，在从站上电时，这些引脚的电平由ET1100作为配置信息锁存，信号被锁存后，引脚可以用作其他用途，引脚信号的方向也可以改变。配置引脚的方法是外接上拉或者下拉电阻，外接上拉电阻时，配置为1；外接下拉电阻时，配置为0。有些配置引脚在配置阶段结束以后，会被用作状态输出引脚来外接LED灯，如果配置为1，则引脚输出为0时LED点亮，如果配置为0，则引脚输出为1时LED点亮。ET1100的引脚配置表如表所示。

![ET1100的引脚配置表](../../../img/ethercat/notes/ET1100的引脚配置表.png)

## 1.3 基于ET1100+STM32的EtherCAT从站设计

EtherCAT硬件电路设计分为2个部分：应用层微处理器电路设计、数据链路层电路设计。这里数据链路层采用倍福公司提供的ET1100从站控制芯片，应用层控制器采用STM32 单片机，这里采用串行SPI方式进行通讯。系统整体的硬件框架如下图所示。

![EtherCAT从站设计](../../../img/ethercat/notes/EtherCAT从站设计.png)

应用层控制器采用STM32处理器，它通过SPI实现与ET1100数据交换，并实现EtherCAT应用层协议。

链路层电路的核心为ET1100，它能处理EtherCAT数据帧，并为从站设备提供数据接口。

晶振用于给ET1100提供时钟信号，EEPROM用于存储从EtherCAT主站下载的配置信息。

ET1100芯片只支持MII（介质独立接口）的以太网物理层PHY器件，本设计中，选用与ET1100兼容的KS8721BL芯片作为PHY芯片。

主站发来的数据，通过网络RJ45连到EtherCAT从站，经过H1102隔离变压芯片隔离变压后，经过KS8721BL芯片后到达ET1100进行相应处理。

# 二、EtherCAT从站硬件设计实例

这里采用ET1100核心板+STM32底板两块板子方式，这样一来方便ET1100用于其他地方，二来方便更换不同方案（STM32/DSP）的底板，以扩展应用范围。

## 2.1 ET1100核心板

ET1100核心板主要参考《工业以太网现场总线EtherCAT驱动程序 设计及应用》书籍及网上搜索的资料进行电路设计，主要包括：

1）ET1100外围配置电路连接：这里采用SPI接口与STM32底板通讯。

![ET1100外围电路连接](../../../img/ethercat/notes/ET1100外围电路连接.png)

2）基于PHY器件KS8721的MII接线

![KS8721接线](../../../img/ethercat/notes/KS8721接线.png)

3）H1102隔离变压芯片及外围配置电路等

![H1102隔离变压芯片](../../../img/ethercat/notes/H1102隔离变压芯片.png)

## 2.2 STM32底板

STM32底板用于实现与ET1100数据交换，这里采用SPI总线 方式。此外，为验证EtherCAT通讯效果，输入上设计了16路拨码开关输入，一路滑动变阻器模拟输入；输出设计16路LED输出。

1）STM32最小系统：

![STM32最小系统](../../../img/ethercat/notes/STM32最小系统.png)

2）系统电源输入及处理

![系统电源输入及处理](../../../img/ethercat/notes/系统电源输入及处理.png)

## 2.3 EtherCAT从站硬件效果图

进行PCB打样制作实物，最终效果图如下：

![从站硬件效果图](../../../img/ethercat/notes/从站硬件效果图.png)

# 三、EtherCAT从站驱动程序分析

 EtherCAT从站采用ET1100+微控制器STM32，其中ET1100芯片负责完成EtherCAT数据帧的处理等链路层功能，是实现EtherCAT数据通讯的核心。
 
 而STM32是EtherCAT系统的应用层处理器，通过SPI总线与ET1100进行数据交换，并实现应用层控制协议。
 
 ET1100芯片功能已经固化在芯片内部，实际应用时只需设计相应的XML配置文件。因此在EtherCAT从站软件设计时，主要需要完成STM32处理器的程序编写。

根据EtherCAT系统软件设计需求可知，在微控制器STM32中进行EtherCAT从站软件设计的架构图如图所示。

由图可知，在STM32设计EtherCAT从站软件时可分为两层：数据链路层和应用层。

* 数据链路层是STM32微处理器与ET1100的数据交换层，采用串行总线SPI实现底层驱动。
* 应用层按照功能也可分为两个部分：
    * EtherCAT基本协议和用户程序。EtherCAT基本协议包括状态机处理，邮箱数据的处理以及周期性过程数据的处理。
    * 用户程序位于程序架构最上层，用于实现用户特定程序控制，例如为实现伺服驱动控制，用户程序可设计为行规CiA402的CoE协议或SoE协议。

![从站软件设计架构图](../../../img/ethercat/notes/从站软件设计架构图.png)

 EtherCAT过程数据通讯的程序流程图如下图所示。
 
 HW_Init()函数初始化STM32的寄存器和硬件配置。
 
 ECAT_Init()函数初始化EtherCAT协议 的相关变量。
 
 在完成系统的初始化之后，程序进入到主循环函数。在这个循环函数里，STM32单片机通过SPI总线读取ET1100芯片的0x220应用层事件请求寄存器。每当有一个EtherCAT事件请求从主站发到从站的时候，应用事件请求寄存器里相应的位就会被置1，读取到这个寄存器的值之后，STM32单片机就清楚了主站的请求。之后，程序会检测一个全局变量来判断从站是否运行在自由模式下，如果从站运行在自由模式下，程序会执行Free_run()函数，这个函数的功能是处理周期性数据传输，STM32通过SPI总线读写ET1100的DPRAM内的数据，完成数据交换。

如果从站没有运行于自由模式，而是运行于同步模式，Free_run()函数的功能会放在一个中断 相应函数中执行，这个中断相应的中断源是EtherCAT协议的同步时钟单元，它在多个从站设备之间产生同步的中断信号，保证多个从站之间的同步特性。之后，程序运行到Al_event()函数，这个函数负责处理非周期事件，主要包括邮箱数据通讯和从站状态机转换。

![过程数据通讯程序流程图](../../../img/ethercat/notes/过程数据通讯程序流程图.png)

EtherCAT协议的状态机包括初始化（Init ）、预运行（Pre-OP）、安全运行（Safe-OP）和运行状态（OP）四种。

* 初始化状态时，主站通过EEPROM里的配置信息对从站的相关寄存器进行配置和初始化，无法进行数据交换；
* 预运行状态时，EtherCAT协议可以进行邮箱数据的通讯，主站通过邮箱数据将一些初始化数据发送给从站，但是不能进行过程数据的传输；
* 安全运行状态时，主站通过对从站的现场管理单元和SM通道的设置，可以发送过程数据给从站，但是从站无法发送过程数据给主站；
* 运行状态下，主站和从站可以进行完整的数据通讯。

在从站进行状态机转换时，从站首先检查状态机对应的SM通道是否配置正确，检查的内容有SM通道大小、SM通道设置是否重叠、SM通道起始地址是否为偶数以及SM通道是否被使能，如果SM通道配置没有问题，则通过应用层状态设置函数设置成为相应的状态。如果从站状态从低级向高级转换，则使能相应的功能，反之，则失能相应的功能。状态机转换的流程图如图所示。

![状态机图](../../../img/ethercat/notes/状态机图.png)

# 四、EtherCAT从站设备描述文件设计

## 4.1 从站设备描述文件ESI
从站设备描述文件ESI（EtherCAT Slave Information）是EtherCAT从站设备的配置文件，文件为XML格式。XML文件编写好后，通过主站程序下载到从站设备的EEPROM中，通过I2C总线与ET1100芯片内部的寄存器进行数据交换，实现配置信息的读取。从站设备描述文件的主要功能是描述EtherCAT从站的配置信息，主要包含以下两个部分内容：EtherCAT从站制造商信息和EtherCAT从站描述信息。从站设备描述文件的结构图如图所示。

![设备描述文件](../../../img/ethercat/notes/设备描述文件.png)

设备描述文件第一部分描述制造商信息，主要包括制造商名称和制造商ID两部分。其中制造商ID可以通过注册ETG协会会员并申请Vendor ID的方法从ETG协会官方获取。

第二部分是从站描述信息，这部分内容对从站设备的基本信息和数据通讯的相关变量进行了配置。
* 从站的基本信息主要包括从站设备的标识、名称和接口类型等，这些信息用来表示特定的从站设备。
* 数据通讯的相关变量包括以下几个部分：FMMU单元的类型、通道数量、映射关系；SM通道的数量、大小、起始地址；过程数据的索引、名称、类型；邮箱协议的选择、邮箱变量的定义和字典映射；分布时钟的使能和EEPROM的配置信息等等。

同时，设备描述文件还有较强的扩展性，制造商除了可以配置上面所述的必要信息之外，还可以根据自己产品开发的需求添加相应的功能模块。

## 4.2 配置信息说明
在从站xml文件设计时，使用Altova XML spy软件编写XML程序，该软件是XML文件的专用编辑器，使用该软件编辑XML文件不仅可以像文本编辑器一样查看XML文件源码，还能够以表格的形式显示属性列表、数据类型和元素符号，能够让用户更直观得浏览修改配置信息。另外利用Notepad++查看和编写xml文件也很清晰，不过不能以表格形式显示。

下面对从站描述文件中一些重要的配置信息做一些说明。

（1）制造商信息：制造商信息包括制造商名称和ID。

（2）设备名称与接口类型：XML文件的Physical定义了设备的接口类型，当使用MII接口0和接口1时，Physical定义为“YY”。设备的名称定义为“SPI-Slave”。

![设备名称与接口类型xml](../../../img/ethercat/notes/设备名称与接口类型xml.png)

（3）FMMU通道设置：定义了3个FMMU通道Outputs、Inputs和Mailbox，分别用于过程数据输出、过程数据输入和邮箱数据通讯。

![FMMU通道设置](../../../img/ethercat/notes/FMMU通道设置.png)

（4）SM通道设置：SM通道一共用到4个。通道1用于邮箱数据输出，起始地址设为0x1000，控制位设为0x26，使能位设为使能；通道2用于邮箱数据输入，起始地址设为0x1080，控制位设为0x22，使能位设为使能；通道3用于过程数据输出，起始地址设为0x1100，控制位设为0x24，使能位设为使能；通道4用于过程数据输入，起始地址

![SM通道设置](../../../img/ethercat/notes/SM通道设置.png)

（5）过程数据设置：在XML文件中，可以配置周期性过程数据。配置信息包括对应的SM通道、FMMU单元、索引号、数据类型、数据长度和数据名称。从站还可以定义其他类型的变量，支持的变量见EtherCATSlaveInformationSpecification。

![过程数据设置](../../../img/ethercat/notes/过程数据设置.png)

（6）邮箱通讯设置：EtherCAT支持4种邮箱协议，分别是：CoE，SoE，FoE和EoE。

（7）分布时钟设置：从站运行有两种模式，一种是自由模式，一种是同步模式。自由模式时，不需要分布时钟单元的同步信号输出；但是在同步模式时，需要ET1100芯片输出同步脉冲。所以同步时钟模块有两种状态，一种是同步信号使能模式，一种是同步信号失能模式。

![分布时钟设置](../../../img/ethercat/notes/分布时钟设置.png)

（8）EEPROM设置：在EtherCAT从站中，需要配置EEPROM的大小和一些寄存器的初始化数据。这里EEPROM的ByteSize大小为2K，相关寄存器的初始化数据为0x050E03EEE803，这个数据主要用来配置过程数据接口信息以及使能同步时钟输出信号的相关硬件驱动。

![EEPROM设置](../../../img/ethercat/notes/EEPROM设置.png)

# 五、EtherCAT从站设计——IO口操作

## 5.1 STM32底层引脚及功能配置

主要完成RCC时钟，GPIO口、AD采样、SPI接口等配置。

### 5.1.1 GPIO口配置：16路拨码开关输入，16路LED输出

```c
void GPIO_init(void)
{
   GPIO_InitTypeDef GPIO_InitStructure;
   
    //OUTPUT:LED0-15
   GPIO_InitStructure.GPIO_Pin = GPIO_Pin_0 | GPIO_Pin_1 | GPIO_Pin_2 | GPIO_Pin_3| GPIO_Pin_4| GPIO_Pin_5| GPIO_Pin_6| GPIO_Pin_7;
   GPIO_InitStructure.GPIO_Mode = GPIO_Mode_Out_PP;  //PB13/14/15复用推挽输出 
   GPIO_InitStructure.GPIO_Speed = GPIO_Speed_50MHz;
   GPIO_Init(GPIOE, &GPIO_InitStructure);//初始化GPIOE
    
   GPIO_InitStructure.GPIO_Pin = GPIO_Pin_8 | GPIO_Pin_9 | GPIO_Pin_10 | GPIO_Pin_11| GPIO_Pin_12| GPIO_Pin_13| GPIO_Pin_14| GPIO_Pin_15;
   GPIO_InitStructure.GPIO_Mode = GPIO_Mode_Out_PP;  //PB13/14/15复用推挽输出 
   GPIO_InitStructure.GPIO_Speed = GPIO_Speed_50MHz;
   GPIO_Init(GPIOE, &GPIO_InitStructure);//初始化GPIOE

     //INPUT:INPUT0-7
     GPIO_InitStructure.GPIO_Pin = GPIO_Pin_8 | GPIO_Pin_9 | GPIO_Pin_10 | GPIO_Pin_11| GPIO_Pin_12| GPIO_Pin_13| GPIO_Pin_14| GPIO_Pin_15;
   GPIO_InitStructure.GPIO_Mode = GPIO_Mode_IPD;  //PB13/14/15复用推挽输出 
   GPIO_InitStructure.GPIO_Speed = GPIO_Speed_50MHz;
   GPIO_Init(GPIOB, &GPIO_InitStructure);//初始化GPIOB
     //INPUT:INPUT8-15
   GPIO_InitStructure.GPIO_Pin = GPIO_Pin_0 | GPIO_Pin_1 | GPIO_Pin_2 | GPIO_Pin_3| GPIO_Pin_4| GPIO_Pin_5| GPIO_Pin_6| GPIO_Pin_7;
   GPIO_InitStructure.GPIO_Mode = GPIO_Mode_IPD;  //PB13/14/15复用推挽输出 
   GPIO_InitStructure.GPIO_Speed = GPIO_Speed_50MHz;
   GPIO_Init(GPIOC, &GPIO_InitStructure);//初始化GPIOC
     
   GPIO_Write(GPIOE,0);//默认LED都灭
}
```

### 5.1.2 ADC采样配置：1路模拟输入

```c
void  Adc_Init(void)
{     
    ADC_InitTypeDef ADC_InitStructure; 
    GPIO_InitTypeDef GPIO_InitStructure;

    RCC_APB2PeriphClockCmd(RCC_APB2Periph_GPIOB |RCC_APB2Periph_ADC1    , ENABLE );      //使能ADC1通道 时钟

    RCC_ADCCLKConfig(RCC_PCLK2_Div6);   //设置ADC分频因子6 72M/6=12,ADC最大时间不能超过14M

    //PB1 作为模拟通道输入引脚                         
    GPIO_InitStructure.GPIO_Pin = GPIO_Pin_1;
    GPIO_InitStructure.GPIO_Mode = GPIO_Mode_AIN;        //模拟输入引脚
    GPIO_Init(GPIOB, &GPIO_InitStructure);    

    ADC_DeInit(ADC1);  //复位ADC1,将外设 ADC1 的全部寄存器重设为缺省值   

   ADC_InitStructure.ADC_Mode = ADC_Mode_Independent;    //ADC工作模式:ADC1和ADC2工作在独立模式
    ADC_InitStructure.ADC_ScanConvMode = DISABLE;    //模数转换工作在单通道模式
    ADC_InitStructure.ADC_ContinuousConvMode = DISABLE;    //模数转换工作在单次转换模式
    ADC_InitStructure.ADC_ExternalTrigConv = ADC_ExternalTrigConv_None;    //转换由软件而不是外部触发启动
    ADC_InitStructure.ADC_DataAlign = ADC_DataAlign_Right;    //ADC数据右对齐
    ADC_InitStructure.ADC_NbrOfChannel = 1;    //顺序进行规则转换的ADC通道的数目
    ADC_Init(ADC1, &ADC_InitStructure);    //根据ADC_InitStruct中指定的参数初始化外设ADCx的寄存器   
    ADC_Cmd(ADC1, ENABLE);    //使能指定的ADC1
    ADC_ResetCalibration(ADC1);    //使能复位校准  
    while(ADC_GetResetCalibrationStatus(ADC1));    //等待复位校准结束
    ADC_StartCalibration(ADC1);     //开启AD校准
    while(ADC_GetCalibrationStatus(ADC1));     //等待校准结束

}        
```

### 5.1.3 SPI配置

```c
void SPI1_Init(void)
{
     GPIO_InitTypeDef GPIO_InitStructure;
      SPI_InitTypeDef  SPI_InitStructure;

    RCC_APB2PeriphClockCmd(    RCC_APB2Periph_GPIOA, ENABLE );//
    RCC_APB2PeriphClockCmd(    RCC_APB2Periph_SPI1,  ENABLE );//
 
    GPIO_InitStructure.GPIO_Pin = GPIO_Pin_5 | GPIO_Pin_6 | GPIO_Pin_7;
    GPIO_InitStructure.GPIO_Mode = GPIO_Mode_AF_PP;  
    GPIO_InitStructure.GPIO_Speed = GPIO_Speed_50MHz;
    GPIO_Init(GPIOA, &GPIO_InitStructure);//

    GPIO_InitStructure.GPIO_Pin = GPIO_Pin_4;
    GPIO_InitStructure.GPIO_Mode = GPIO_Mode_Out_PP;  //
    GPIO_InitStructure.GPIO_Speed = GPIO_Speed_50MHz;
    GPIO_Init(GPIOA, &GPIO_InitStructure);//

    GPIO_InitStructure.GPIO_Pin = GPIO_Pin_2|GPIO_Pin_3;
    GPIO_InitStructure.GPIO_Mode = GPIO_Mode_IN_FLOATING;  
    GPIO_InitStructure.GPIO_Speed = GPIO_Speed_50MHz;
    GPIO_Init(GPIOA, &GPIO_InitStructure);//

     GPIO_SetBits(GPIOA,GPIO_Pin_5|GPIO_Pin_6|GPIO_Pin_7);  
    GPIO_SetBits(GPIOA, GPIO_Pin_4);

    SPI_InitStructure.SPI_Direction = SPI_Direction_2Lines_FullDuplex;  //设置SPI单向或者双向的数据模式:SPI设置为双线双向全双工
    SPI_InitStructure.SPI_Mode = SPI_Mode_Master;        //设置SPI工作模式:设置为主SPI
    SPI_InitStructure.SPI_DataSize = SPI_DataSize_8b;        //设置SPI的数据大小:SPI发送接收8位帧结构
    SPI_InitStructure.SPI_CPOL = SPI_CPOL_High;        //串行同步时钟的空闲状态为高电平
    SPI_InitStructure.SPI_CPHA = SPI_CPHA_2Edge;    //串行同步时钟的第二个跳变沿（上升或下降）数据被采样
    SPI_InitStructure.SPI_NSS = SPI_NSS_Soft;        //NSS信号由硬件（NSS管脚）还是软件（使用SSI位）管理:内部NSS信号有SSI位控制
    SPI_InitStructure.SPI_BaudRatePrescaler = SPI_BaudRatePrescaler_256;        //定义波特率预分频的值:波特率预分频值为256
    SPI_InitStructure.SPI_FirstBit = SPI_FirstBit_MSB;    //指定数据传输从MSB位还是LSB位开始:数据传输从MSB位开始
    SPI_InitStructure.SPI_CRCPolynomial = 7;    //CRC值计算的多项式
    SPI_Init(SPI1, &SPI_InitStructure);  //根据SPI_InitStruct中指定的参数初始化外设SPIx寄存器
//     SPI_I2S_ITConfig(SPI1,SPI_I2S_IT_RXNE,ENABLE);
    SPI_Cmd(SPI1, ENABLE); //使能SPI外设  

} 
```

### 5.1.4 SPI通讯程序：包括8位、16位、32位数据读取和写入，这里列出8位数据通讯程序：

```c
u8 spi_read_8(u16 address)
{
     u8 high;
     u8 low;
     u8 result;
     u16 temp;
     temp=(address<<3)|(0x02);
     high=(u8)(temp>>8);
     low=(u8)temp;
     GPIO_ResetBits(GPIOA, GPIO_Pin_4);
     SPI1_ReadWriteByte(high);
     SPI1_ReadWriteByte(low);
     result=SPI1_ReadWriteByte(0xFF);
     GPIO_SetBits(GPIOA, GPIO_Pin_4);
     return result;
}

void spi_write_8(u16 address,u8 data)
{
     u8 high;
     u8 low;
     u8 result;
     u16 temp;
     temp=(address<<3)|(0x04);
     high=(u8)(temp>>8);
     low=(u8)temp;
     GPIO_ResetBits(GPIOA, GPIO_Pin_4);
     SPI1_ReadWriteByte(high);
     SPI1_ReadWriteByte(low);
     SPI1_ReadWriteByte(data);
     GPIO_SetBits(GPIOA, GPIO_Pin_4);
}
```

## 5.2 ESC驱动程序
### 5.2.1 从站驱动程序头文件ec_def.h

 从站驱动程序头文件主要定义了重要的常章、数据结构及全局变章。这里参考《工业以太网现场总线EtherCAT驱动程序设计及应用》书籍进行设计。这里仅列出部分

```c
//协议相关变量定义，主要为ProcessData和MailBox
#define    MAX_RX_PDOS 0x0001
#define MAX_TX_PDOS 0x0001
#define MIN_PD_WRITE_ADDRESS 0x1000
#define MAX_PD_WRITE_ADDRESS 0x2000
#define MIN_PD_READ_ADDRESS 0x1000
#define MAX_PD_READ_ADDRESS 0x2000
#define NO_OF_PD_INPUT_BUFFER 0x0003
#define NO_OF_PD_OUTPUT_BUFFER 0x0003

#define MAX_PD_INPUT_SIZE 0x0040
#define MAX_PD_OUTPUT_SIZE 0x0040
#define MAX_MB_INPUT_SIZE 0x0040
#define MAX_MB_OUTPUT_SIZE 0x0040
#define MIN_MBX_SIZE 0x0020
#define MAX_MBX_SIZE 0x0400
#define MIN_MBX_WRITE_ADDRESS 0x1000
#define MIN_MBX_READ_ADDRESS 0x1000
#define MAX_MBX_WRUTE_ADDRESS 0x2000
#define MAX_MBX_READ_ADDRESS 0x2000
```

### 5.2.2 ESC基本操作函数
对ESC的操作，主要是根据ESC各寄存器的地址，然后进行相应读写操作。下面列出其中几个重要的操作函数：

（1）设置应用层状态：
```c
void SetAlStatus(u16 alstatus,u16 alstatuscode)
{
    spi_write_16(0x0130,alstatus);
    if(alstatuscode!=0xFF)
    spi_write_16(0x0134,alstatuscode); 
}
```

（2）设置事件中断屏蔽寄存器
```c
void set_intmask(u16 intMask)
{
    u16 mask;
    mask= spi_read_16(0x0204);
    mask=mask|intMask;
    spi_write_16(0x0204,mask);
}

void reset_intmask(u16 intMask)//复位中断屏蔽寄存器
{
    u16 mask;
    mask= spi_read_16(0x0204);
    mask=mask&intMask;
    spi_write_16(0x0204,mask);
}
```
（3）SM通道操作程序：
```c
void enable_syncmanchannel(u8 channel)//使能SM运行
{
    u16    address;
    u8 temp;
    address=0x0800+channel*0x08;
    temp=spi_read_8(address+7);
    temp &=~((u8)SM_PDIDISABLE);
    spi_write_8(address+7,temp);
}

void disable_syncmanchannel(u8 channel)//禁止SM运行
{
    u16    address;
    u8 temp;
    address=0x0800+channel*0x08;
    temp=spi_read_8(address+7);
    temp |=((u8)SM_PDIDISABLE);
    spi_write_8(address+7,temp);
}

TSYNCMAN get_sm(u8 channel)//获取SyncManager寄存器通道号
{
     TSYNCMAN temp;
     u16 address;
     address=0x0800+channel*0x08;
     temp.sm_physical_addr=spi_read_16(address);
     temp.sm_length=spi_read_16(address+2);
     temp.sm_register_control=spi_read_8(address+4);
     temp.sm_register_status=spi_read_8(address+5);
     temp.sm_register_activate=spi_read_8(address+6);
     temp.sm_register_pdictl=spi_read_8(address+7);
     return temp;
}
```

## 5.3 应用层IO操作函数

### 5.3.1 main函数
```c
int main()
{
//    int i=0;
    HW_init();
    ECAT_init();                          
    while(1)
    {
        //读应用事件请求寄存器
        EscAlEvent=spi_read_32(0x0220);
        if(!bEscIntEnabled)
        {
             //未使能中断，处于自由运行模式
            free_run();        //查看周期性数据
        }
        al_event();      //应用层事件处 理，包括状态机和非周期通讯
            }

    return 0;
}
```
### 5.3.2 IO数据读取函数
```c
void readoutputdata(void)
{
    u16 i;
    u16 address;
    u16 tmp;

    for(i=0,address=nEscAddrOutputData;i<nPdOutputSize;i++,address++)
    {
        aPdOutputData[i]= spi_read_8(address);
    }
    tmp=aPdOutputData[0]+ (aPdOutputData[1]<<8);//接收主站发来的数据
    GPIO_Write(GPIOE,tmp);//通过LED上进行显示
    
}
```
### 5.3.3 数据IO写入函数
```c
void writeinputdata(void)
{
   u16 i;
   u16 address;
   
   for(i=0,address=nEscAddrInputData;i<nPdInputSize;i++,address++)
     {
       if(i==0)spi_write_8(address,GPIO_ReadInputData(GPIOB)>>8);
         else if(i==1)spi_write_8(address,(GPIO_ReadInputData(GPIOC)%256));
         else if(i==2)spi_write_8(address,ADvalue/256);//模拟量分为高低位发送
         else if(i==2)spi_write_8(address,ADvalue%256);
         else spi_write_8(address,0xAA);     
     }
}
```



