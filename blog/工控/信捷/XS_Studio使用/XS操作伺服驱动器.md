前面的操作不再阐述
# 一、添加伺服设备

直接扫描设备，然后对伺服进行添加，添加的伺服驱动器会自动开启轴：

![伺服](../../../../img/xinje/xs-studio/伺服.png)

双击“轴”可打开对应轴的配置界面：

![双击轴](../../../../img/xinje/xs-studio/双击轴.png)

# 二、EtherCAT诊断界面

在EtherCAT主站界面可选择启用EtherCAT诊断功能。

![EtherCAT诊断界面](../../../../img/xinje/xs-studio/EtherCAT诊断界面.png)

可以在设备诊断页面下查看相关事件运行状态：

![设备诊断页面](../../../../img/xinje/xs-studio/设备诊断页面.png)

也可以在Ethercat主站中的Ethercat IEC对象中的ETherCAT0_Diag中可以看到诊断的错误信息，并可在程序中调用监控：

![EtherCAT主站诊断界面](../../../../img/xinje/xs-studio/EtherCAT主站诊断界面.png)

参数如下：

![主站诊断参数](../../../../img/xinje/xs-studio/主站诊断参数.png)

以信捷DS5C1为例，在XINJE_DS5C1_CoE_Drive_Rev4_0中Ethercat IEC对象中的XINJE_DS5C1_CoE_Drive_Rev4_0_Diag中可以看到诊断的错误信息，并可在程序中调用监控：

![从站诊断界面](../../../../img/xinje/xs-studio/从站诊断界面.png)

# 三、编写程序

1. 添加POU：在Devices 一栏中右击Application 依次选择Add Object--POU...。对添加的POU 命名并
选择编程方式后点击Add 添加。本例中选择连续功能图（CFC）的形式编程。

![添加POU](../../../../img/xinje/xs-studio/添加POU.png)

![添加CFC](../../../../img/xinje/xs-studio/添加CFC.png)

双击添加的POU，就可在POU界面进行编程。注意：POU要添加到任务里，因为后续的编译命令，只编译添加到任务中的程序。如果创建的POU没有添加到任务中，编译命令不对该POU进行语法检查。右击EtherCAT_Task，选择Add object--Program call，在Add Program call对话框中填入“POU”，最后点击Add进行添加。

![添加程序调用](../../../../img/xinje/xs-studio/添加程序调用.png)

2. 调用功能块

在POU界面，调用一个MC_POWER功能块用来控制轴使能。选中工具栏中的Box，拖入编程界面中，输入MC_POWER。

将此功能块链接到第一个从站轴的变量，如图所示，输入MC_POWER_0，编程界面会自动生成需要声明的变量。

添加“输入”并将此功能块链接到第一个从站轴。选中工具栏中的Input，拖入编程界面中，双击该控件，点击，在弹出的Input Assistant对话框中选择IoConfig_Globals--SM_Drive_GenericDSP402，最后点击OK。

其他同理：

![CFC程序编写](../../../../img/xinje/xs-studio/CFC程序编写.png)

# 四、建立视图

添加视图。在Devices一栏中右击Application依次选择Add Object—Visualization...。对添加的视图命名并选择编程方式后点击Add添加。

![添加视图](../../../../img/xinje/xs-studio/添加视图.png)

双击Devices一栏中的Visualization，就可在视图界面添加所需的视图。例如可在工具栏中搜索power，将使能功能的视图控件拖入视图画面中。

将视图配置为如下图所示：

![视图配置](../../../../img/xinje/xs-studio/视图配置.png)

可以在如图所示位置将视图与变量进行绑定：

![视图绑定对象](../../../../img/xinje/xs-studio/视图绑定对象.png)


# 五、在线控制

可以设置轴的参数：

![可以设置轴的参数](../../../../img/xinje/xs-studio/可以设置轴的参数.png)

设置参数完毕后，对程序进行编译进行语法检查，然后登录运行。


此时在视图中可设置电机需要运动的距离、速度等参数。依次点击MC_Power功能块中的bDriveStart—bRegulatorOn—Enable使电机正常使能。最后点击MC_MoveRelative功能块中的Execute，即可启动相对位置运动。

![轴运行](../../../../img/xinje/xs-studio/轴运行.png)

