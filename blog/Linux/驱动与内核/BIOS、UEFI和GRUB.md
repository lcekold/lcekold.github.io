# 一、BIOS和UEFI

当按下电脑的电源键之后，最先开始工作的是主板上的固件程序，BIOS和UEFI是电脑启动时用于初始化硬件并加载操作系统的两种固件。

现在主板上的固件程序一般分为两种：

* BIOS (Basic Input/Output System)：BIOS 是基本输入输出系统 (Basic Input Output System) 的缩写，是电脑在启动时运行的第一个软件，负责执行开机自检 (POST)。BIOS 数据存储在主板的非易失性内存芯片中，即使关机后配置也不会丢失。所有 PC 主板都会预装 BIOS，你可以在 Windows 加载前或加载后进入 BIOS 设置。

    在进入 BIOS 后，你可以修改许多设置，如硬盘启动顺序、日期时间、电源选项，还可以查看系统电压、风扇转速等信息。保存设置并退出后，电脑就会重启并应用新的配置，BIOS 会指示硬件执行相应操作。

* UEFI (Unified Extensible Firmware Interface)：是统一可扩展固件接口 (Unified Extensible Firmware Interface) 的缩写，是传统 BIOS 的现代替代品。作为一个功能更强大的小型软件，UEFI 不仅能够让用户控制电脑硬件，有些甚至还能连网进行版本更新。UEFI 采用了图形用户界面，PC 制造商可以根据品牌需求对其进行定制。

    UEFI 使用 GPT 分区标准，取代了旧的 MBR 标准。这让 UEFI 可以从超过 2TB 的大容量硬盘启动，而且理论上也没有磁盘大小限制。它支持 32 位和 64 位系统启动，并提供了安全启动 (Secure Boot) 等功能，不仅启动速度更快，还能检测恶意 软件，确保启动过程未被篡改。

    在硬件监控方面，UEFI 也比 BIOS 更具优势。它不仅能提供更详细的内存和 CPU 信息，还支持更新的硬件，如 NVMe，并允许在预启动环境中使用 USB 3.0 设备。
    
    有的老版UEFI界面继承了BIOS的一部分风格：
        
    ![老版UEFI界面](../../../img/linux/驱动/老版UEFI界面.jpg)
    
    现代UEFI界面用更现代化的界面进行替代，并且支持鼠标操作

    ![现代UEFI界面](../../../img/linux/驱动/现代UEFI界面.png)

# 二、GRUB

GRUB 是一个用于加载和管理系统启动的完整程序。它是 Linux 发行版中最常见的引导程序(bootloader)。引导程序是计算机启动时运行的第一个软件。它加载 操作系统的内核，然后再由内核初始化操作系统的其他部分（包括 Shell、显示管理器、桌面环境 等等）。

## 2.1 GRUB屏幕

通常情况下，第一行是你的 Linux 发行版。如果你看到类似高级选项的东西，你可以进入其中，找到一些以 “linux-generic-x-y-z” 等开头的行。

当你的 Linux 发行版更新内核版本时，它至少会保留一个旧版本。你可以选择启动到旧的 Linux 内核，以防你的系统遇到新更新的 Linux 内核的任何问题。

在基于 Ubuntu 的发行版中，你也可以看到一个恢复选项。

![GRUB屏幕](../../../img/linux/驱动/GRUB屏幕.png)

## 2.2 GRUB编辑菜单项
选择对应的系统，然后按下E键，可以进入编辑菜单项。这样你就可以在内核加载前修改它的参数。

![GRUB编辑菜单项](../../../img/linux/驱动/GRUB编辑菜单项.png)

你也可以在 GRUB 菜单界面上按 c 键来进入 GRUB 的命令行菜单。

## 2.3 GRUB配置文件

你在菜单界面里对 GRUB 所做的任何改变都是暂时的。如果你想对 GRUB 做一些永久性的改变，比如改变默认的超时时间，你可以在 Linux 系统启动后修改 GRUB 配置文件。

默认的 GRUB 配置文件是 /etc/default/grub。还有一个 /etc/default/grub.d 目录，里面也存放一些配置。你可以直接编辑 /etc/default/grub 文件，但是我还是建议通过在这个目录中添加配置文件（.cfg 文件）进行额外的修改。

![GRUB配置文件](../../../img/linux/驱动/GRUB配置文件.png)

你必须 更新 GRUB 才能使这些修改生效。

# 三、一次拯救Linux系统的流程

之前我一不小心将Linux下的终端配置错误（将系统默认的shell改成了不存在的/bin/zsh），导致这个用户下的终端无法打开，这意味着我没办法登录上这个用户，登录不上用户我就没办法执行任何操作，此时此刻我又没有其它用户可以切换，因此只能尝试通过grub进行修复。

1. 狂按F7 进入 UEFI启动菜单
2. 选择ubuntu (PCIe SSD) -> 单按一次 ESC -> 进入 GRUB
3. 选中 Ubuntu 按 e -> 修改内核行 -> Ctrl+X -> 进入最高权限
4. 找到linux /boot/vmlinuz... 这一行，把末尾改成了 rw init=/bin/bash。告诉 Linux 内核跳过所有服务加载（systemd）、跳过密码验证，直接给一个最高权限的 bash 命令行
5. 将/etc/passwd 里的 zsh 改回了 bash，进行同步然后重启，成功解决问题。

# 四、GRUB与UBOOT

GRUB和UBOOT其实都属于一种Bootloader，但GRUB：主要服务于 x86 架构（比如 Intel、AMD 的 CPU）。而U-Boot (Das U-Boot)：主要服务于 ARM、MIPS、RISC-V 等嵌入式架构。

* GRUB通常运行在有显示器、键盘、鼠标的环境下。它有图形菜单，支持按 e 编辑。
* 而U-Boot：通常运行在没有显示器的“裸板”上。它一般通过串口（UART）连接到电脑，用类似 PuTTY 或 MobaXterm 的终端来交互。它的菜单极其简陋，甚至连方向键都用不了，只能敲字符命令（比如 setenv, bootm, tftp）。

* GRUB非常庞大。它内置了文件系统驱动（能直接认识 ext4、NTFS、FAT32），所以它能直接读取 /boot/grub/grub.cfg 这个配置文件，甚至能读取 Ubuntu 内核。它能启动 Linux、Windows、macOS 等多种系统。
* U-Boot更为精简。它通常没有内置完整的文件系统驱动（为了节省芯片空间），启动系统的方式往往是通过网络（TFTP）下载内核，或者从特定的闪存（NAND/eMMC）地址直接读取。它通常只启动 Linux 或 RTOS（实时操作系统）。

