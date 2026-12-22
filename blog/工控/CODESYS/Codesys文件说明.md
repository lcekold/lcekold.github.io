# 一、系统中关于Codesys重要目录和文件说明

* 安装目录：/data/app/codesys
* 可执行文件：codesyscontrol
* 配置文件：CODESYSControl.cfg
* 动态库路径：/data/app/codesys/lib
* 支持参数：start、stop、restart、reload
* 开机自启文件：/etc/init.d 下的文件会自动加载运行，其中有关codesys自启动的文件为：S81start
* codesys启动脚本：/data/script/S81start.sh   这个脚本会找到/data/script/S81start中的所有子脚本然后加载运行，其中包括了codesys

# 二、固件内容

固件中的相关文件及其内容，可以分为 4 类：可执行程序，库文件，配置文件，用户程序。

## 2.1 可执行程序

也就是 codesyscontrol.bin 文件，这是 Codesys 官方提前编译好的（编译器针对：x86 Linux 环境），这是二进制文件，看不到有意义的内容，只能看一下该文件属性信息：

![codesyscontrol](../../../img/codesys/codesyscontrol.png)

## 2.2 库文件

即 lib 目录下的文件，这是 Codesys 方案中下位机开发工作的重点文件。

![codesys库文件](../../../img/codesys/codesys库文件.png)

上图中几个 .so 文件都是标准的动态链接库，每一个库文件都用来完成一定的功能。

整个 Runtime 需要完成的功能有很多，每个功能的代码可以直接被编译在可执行文件 codesyscontrol 中，也可以编译成独立的动态链接库文件，然后放在 lib 目录下。

codesyscontrol 进程在启动阶段会根据配置文件中提供的信息，到 lib 目录下查找指定的 .so 动态库文件，然后加载到内存中执行。

在 Codesys 解决方案中，这里的每一个 .so 动态库文件，都称之为：组件。如果我们想编写自己的组件来完成特定的功能，就需要按照 Codesys 提供的组件模板来编写代码，然后编译成 .so 动态链接库文件，放到 lib 目录下，并且在配置文件中进行登记，这部分内容也是下位机开发的主要工作。

## 2.3 配置文件

在脚本文件中可以看到，在程序启动的时候，指定了配置文件的路径：

    /opt/codesyscontrol/CODESYSControl.cfg

这个文件中又引用了另一个 .cfg 配置文件：

    [CmpSettings]
    FileReference.0=SysFileMap.cfg, SysFileMap
    ;SplitDatabases=1
    ;FileReference.1=/etc/Configurationfile.cfg

这里挑几个重要的配置信息来看一下：

1. 引用其它配置文件

        [CmpSettings]
        ;FileReference.1=/etc/Configurationfile.cfg

2. 配置日志文件的大小、个数

        [CmpLog]
        Logger.0.Name=PlcLog
        Logger.0.Enable=1
        Logger.0.MaxEntries=200000
        Logger.0.MaxFileSize=3000000
        Logger.0.MaxFiles=3
        ; SysOutBackend:
        Logger.0.Backend.0.ClassId=0x0000010B
        ; SysFileBackend:
        Logger.0.Backend.1.ClassId=0x00000104
        ;Logger.0.Filter=0xFFFFFFFF

3. 登记动态加载的组件（就是 /lib 目录下的动态链接库文件）

        [ComponentManager]
        OverloadableFunctions=1
        Component.1=SysTargetOEM
        Component.2=XJ_IoDrv
        Component.3=XJ_PlcStatus
        Component.4=XJ_MPStore
        Component.5=XJ_Modbus
        Component.6=XJ_SysInfo
        Component.7=XJ_Switch
        Component.8=XJ_Shell
        Component.9=XJ_HBUS
        Component.10=CmpBlkDrvCom
        Component.11=XJ_MAC
        Component.12=XJ_EventHandle
        Component.13=XJ_DevInfo
        Component.14=XJ_Diagnosis
        Component.15=XJ_QualityInfo
        Component.16=XJ_RenameApp
        Component.17=XJ_FTP
        Component.18=XJ_NTPClient
        Component.19=XJ_ETCDiagnosis
        Component.20=XJ_Compress
        Component.21=XJ_CodeConversion
        Component.22=XJ_TaskAutoBinding

4. 登记用户下载的程序

        [CmpApp]
        Bootproject.RetainMismatch.Init=1
        ;RetainType.Applications=InSRAM
        ;Application.FirstLoadInitRetains=1
        Application.1=Application

    用户每次下载的用户程序都会登记在这里，在 Runtime 启动阶段会从配置文件中读取登记的所有 Application 程序（Application.1，Application.2，...），然后加载、执行。

## 2.4 用户程序

固件刚安装完成之后，是没有用户程序的。只有通过上位机 IDE 编写程序、编译程序、然后下载到下位机中之后，才能看到 .app 格式的文件，如下：

![用户程序](../../../img/codesys/用户程序.png)

.crc 文件是对 .app 文件的校验，在加载阶段会检查文件是否完整、有效。.app 文件是 Codesys 的私有格式，里面的内容比较复杂，基本上包括了我们在上位机中的所有操作，例如：编写的程序、设备组态、参数配置等等。

