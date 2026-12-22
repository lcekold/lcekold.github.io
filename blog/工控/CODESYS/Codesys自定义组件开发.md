# 一、安装 CODESYS Control SL Extension Package 

## 1.1 CODESYS Control SL Extension Package 的作用
CODESYS Control SL Extension Package 是 CODESYS 官方提供的一个运行时扩展开发包。它的核心作用就是让用户能够突破标准 IEC 语言的功能边界，通过编写 C 语言代码来深度定制和控制 PLC 的底层运行时（Runtime）。

这个扩展包为你用户供了标准的接口和工具链，使用户能够用 C 语言实现自定义功能，并将其作为独立的动态组件（Shared Object，即 .so 文件） 集成到 CODESYS 运行时中，最终供用户的 IEC 应用程序调用。

## 1.2 包内核心组件：Extension SDK

ExtensionSDK包含了开发所需的全部资源：头文件、Makefile 模板、接口定义等，帮助你生成正确的 C 代码框架并编译出符合 Runtime 架构（如 ARM64）的 .so 文件。它通常位于 CODESYS 安装目录下，例如：
C:\Program Files\CODESYS <version>\CODESYS\CODESYS Control SL Extension Package\<version>\ExtensionSDK

# 二、在CODESYS IDE中创建IEC库并声明外部函数

打开CODESYS，新建一个IEC库工程

![创建IEC库](../../../img/codesys/创建IEC库.png)

打开工程信息界面，填入关键字段，这些字段会成为库的身份标识。

![打开工程信息](../../../img/codesys/打开工程信息.png)

* Company：MyCompany
* Title：TestExtLib
* Version：1.0.0.0

![编写工程信息](../../../img/codesys/编写工程信息.png)

创建一个POU文件选择类型为函数，命名为ScaleOffset_cext。注意函数名中必须包含 _cext，这是 CODESYS 识别外部 C 实现的约定。

函数接口定义如下：

```js
FUNCTION ScaleOffset_cext : REAL
VAR_INPUT
    fInput  : REAL;
    fScale  : REAL;
    fOffset : REAL;
END_VAR
```

![创建POU程序](../../../img/codesys/创建POU程序.png)

右键点击该函数 → 属性 → 编译，勾选 “外部实现（External implementation）”

![选择外部实现](../../../img/codesys/选择外部实现.png)

最后，通过菜单 编译 → 生成运行时系统文件，在对话框中选择同时生成 M4 接口文件 和 C 存根文件，保存到一个你方便访问的位置。

![生成运行时系统文件](../../../img/codesys/生成运行时系统文件.png)

# 三、在Linux 编译环境中构建共享库

将 Extension SDK 从 CODESYS 安装目录复制到你的 Ubuntu 系统中。SDK 通常位于 CODESYS Control SL Extension Package/<version>/ExtensionSDK，下文用 <SDKDIR> 指代该路径。

创建一个新的项目目录（例如 ~/myext），进入该目录，然后用 SDK 的 Makefile 初始化项目结构：

```bash
cd ~/myext
make -f <SDKDIR>/makefile newproject
```

这条命令会生成组件所需的 Makefile 骨架和目录结构。

![初始化项目结构](../../../img/codesys/初始化项目结构.png)

将第一步生成的两个文件复制到 ~/myext 中。现在编辑 testtext.c，用下面的实现替换存根内容：

```c
#include "CmpStd.h"
#include "CmpErrors.h"
#include "CmpItf.h"
#include "testextDep.h"

void CDECL CDECL_EXT scaleoffset_cext(scaleoffset_cext_struct *p)
{
    // 直接使用你找到的成员变量名进行赋值
    p->ScaleOffset_cext = (p->fInput * p->fScale) + p->fOffset;
}
```

这里的关键设计是：C 函数不直接“返回”值，而是通过第一个指针参数 pfResult 写回结果。这是 CODESYS 外部函数的标准交互方式，IEC 侧的返回值会被编译器映射为一个隐式的输出指针。其余参数也都是指针，IEC 中的 REAL 变量在调用时以引用方式传入。

然后在~/myext 中执行编译：

```bash
make all
```
成功后，会在 out/ 目录下生成 libtesttext.so（名称取决于你的库名/组件名，格式为 libCmp<ComponentName>.so）。

![生成so文件](../../../img/codesys/生成so文件.png)


# 四、将组件部署到目标PLC并注册

SSH 登录 PLC，将编译好的 .so 文件复制到 PLC 的 库搜索路径，我这里放在了/data/app/codesys/lib/ 下

![将so放在目标PLC下](../../../img/codesys/将so放在目标PLC下.png)

编辑 CODESYSControl.cfg文件，在文件的 [ComponentManager] 节中，新增一行

```js
[ComponentManager]
; ... 已有条目保持不变 ...
Component.28=testext
```
![将新组件加入](../../../img/codesys/将新组件加入.png)

停止并重新启动 Runtime 服务，使配置生效，直接重启PLC也可以

# 五、验证组件加载并在IEC中调用

新建一个PLC程序，首先将自定义的库进行安装

![安装库](../../../img/codesys/安装库.png)

可以看到库已经安装成功：

![库安装成功](../../../img/codesys/库安装成功.png)

再在库管理器中添加库

![库管理器中添加库](../../../img/codesys/库管理器中添加库.png)

编写PLC程序：

```js
PROGRAM PLC_PRG
VAR
	fRaw	: REAL := 12.0;
	fScaled	: REAL;
END_VAR

fScaled := ScaleOffset_cext(fInput := fRaw,fScale := 2.0,fOffset := 1.0);
```

然后进行编译下载，然后登录到设备中运行：

![运行程序示例](../../../img/codesys/运行程序示例.png)

# 六、登录设备时报错了如何查找问题
如果登录设备的时候报错，比如报以下这种错误：

![报错解决](../../../img/codesys/报错解决.png)

可以打开日志文件进行查看，在XM700这个设备中，日志文件放在了/data/app/codesys/App/Log/中，文件名为PlcLog.csv中，打开这个文件

![打开日志文件](../../../img/codesys/打开日志文件.png)

翻到最后面就可以看到最新的日志信息，其中会介绍登录时遇到的问题，当然这个文件也可以查看其他过程中产生的问题报错信息：

![日志信息](../../../img/codesys/日志信息.png)

看不懂的情况下，可以将日志信息直接交给AI进行分析。

