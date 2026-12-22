# 一、架构介绍

Codesys Runtime是基于面向组件(插件)模型的体系结构，Runtime的每个功能被分隔在一个或多个组件中。每个组件都有一个定义良好的接口。通过这个接口，其他组件可以访问这个组件。

Codesys架构框图如下：

![CODESYS架构框图](../../../img/codesys/Codesys架构框图.png)

* 基本组件是组件管理器。这是Runtime中必须存在的中心组件。组件管理器加载并初始化所有组件并启用组件之间的连接。Runtime最开始执行的组件
* 第二个重要部分是系统组件。这些组件代表硬件和操作系统抽象层(特定的操作系统接口封装)。通过此系统接口，所有其他组件可以编写绝对可移植且独立于处理器和操作系统。每个系统组件都有其 特定功能，例如文件访问、访问堆内存、访问串行接口等。
* 第三部分是通信堆栈。它由几个实现与客户端通信的组件（CODESYS、HMI 等） 或其他运行时系统
* 第四部分是应用程序管理组件。 主要是IEC应用程序的执行、调试和监控。PLC任务处理是由两个组件进行管理：IEC 任务管理器和调度器。
* 第五部分是核心组件。这些组件提供运行时系统的其余功能。如Runtime配置，日志，设备身份验证，事件处理等功能。

对于OEM客户，有以下方法可以扩展Runtime：
1. 替换现有的组件
2. 编写自己的组件(如高速IO)

# 二、组件接口架构

## 2.1 组件的链接方式

组件的链接方式有以下2种：
1. 静态链接：所有组件链接生成一个可执行文件(嵌入式M4仅支持静态链接)
2. 动态链接：组件生成动态可加载模块(dll/so)，在Runtime启动时进行动态加载

链接方式需要使用宏指定：
* STATIC_LINK：用于静态链接
* DYNAMIC_LINK(或无)：动态链接，默认使用此方式

## 2.2 调用约定

如果组件cmp1想调用cmp2的函数（如Add()），cmp1不能直接调用Add函数，需通过特殊的宏(CAL_macro)来实现，即CAL_Add

![CAL_macro](../../../img/codesys/CAL_macro.png)

如上图所示，该宏的生成是借助GNU M4开源脚本工具，Codesys已帮助我们定义好了脚本规则，可快速生成以上宏。

宏展开后的作用：

* 静态链接时：#define CAL_Add Add。此时大家都在一起编译，直接写 Add() 就能找到。
* 动态链接时：#define CAL_Add pFAdd。此时 cmp2 可能是个独立动态库，cmp1 拿不到直接地址，必须通过一个函数指针（pFAdd）去间接调用。
* C++时：#define CAL_Add IInterface::Add。通过接口类来调用。


## 2.3 导出约定

组件cmp1想要使用cmp2的函数(如Add())，Add函数必须由组件cmp2在ExportFunctions函数中导出，也就是说函数需要对外暴露出去，这是通过导出宏(EXP_macro)实现的，即EXP_Add。

![EXP_macro](../../../img/codesys/EXP_macro.png)

该宏的生成是借助GNU M4开源脚本工具，Codesys已帮助我们定义好了脚本规则，可快速生成以上宏。

宏展开后的作用：
* 静态链接时：#define EXP_Add ERR_OK。直接返回成功，因为静态链接下，链接器自动处理符号，不需要注册。
* 动态链接时：#define EXP_Add CmRegisterAPI("Add", (void *)Add)。cmp2 会在初始化时，调用组件管理器的注册接口，把 Add 这个函数的名字和实际地址，登记到系统的全局 API 列表里。
* C++时：#define EXP_Add ERR_OK。直接返回成功，交给 C++ 的接口机制处理。

        注：这里的“C++时”，指的是组件采用 C++ 语言编写，或者系统通过 C++ 的抽象接口（Interface）机制来进行组件间通信的编译和链接环境。
        
        在 C 语言（无论是静态还是动态链接）中，组件之间通常是通过函数名（字符串符号）或函数指针来互相寻找的。但在C++中组件化机制完全不同，C++ 使用面向对象的机制。组件之间通常不是通过字符串名字找函数，而是通过抽象基类（接口类）和虚函数表（vtable）来调用。这个调用是在编译期就通过虚函数表（vtable）的偏移量确定好的。根本不需要在运行时通过字符串 "Add" 去全局表中查找地址。因此，C++ 环境下不需要像 C 语言动态链接那样进行运行时注册。EXP_Add 宏自然就没有实际工作要做了，直接返回 ERR_OK 占个位即可。

## 2.4 导入约定

组件cmp1想要使用cmp2的函数(如Add())，组件cmp1必须在ImportFunctions函数中导入，这是通过导入宏(GET_macro)实现的，即GET_Add
![GET_macro](../../../img/codesys/Get_macro.png)

在动态链接的情况下，可以看到有一个函数指针来保存指向函数的地址。因此需要一个使用宏(USE_macro)来声明这些函数指针，即USE_Add。

![USE_macro](../../../img/codesys/USE_macro.png)


## 2.5 组件接口调用示例

cmp1.c
```c
USE_Add; 
int ImportFunctions(void) 
{ 
    GET_Add; 
} 
int Code(void) 
{ 
 … 
    CAL_Add; 
 … 
}
```

cmp2.c
```c
int ExportFunctions(void) 
{ 
    EXP_Add; 
}
```

## 2.6 组件管理器

是Runtime的中心组件，Runtime最开始运行的组件，主要有以下工作：

1. 启动期间动态或静态加载所有组件
2. 每个组件需有ComponentEntry()函数接口，组件管理器调用此函数初始化每个组件
3. 组件管理器调用组件的ImportFunctions()函数，导入其它组件的API函数接口地址
4. 组件管理器调用组件的ExportFunctions()函数，导出组件的API函数接口地址供其它组件进行调用
5. 组件管理器调用组件的HookFunction()函数，执行组件的初始化，周期调用，组件释放退出等操作。

组件管理器调用CMInit函数加载并初始化所有组件，如果此函数没有返回错误，则Runtime启动成功，组建管理器调用CMExit函数释放并退出所有组件，如果此函数没有返回错误，则Runtime退出成功。

## 2.7 构建自己的组件

### 2.7.1 组件头文件

每个组件至少定义两个头文件，接口头文件和依赖头文件。

#### 2.7.1.1 接口头文件
接口头文件声明当前组件要向外界提供（导出）哪些函数。它决定了 ExportFunctions() 里具体要做哪些事情。

接口头文件cmpxxxItf.h是由cmpxxxItf.m4生成，它包含组件的接口，所有需要对外导出的函数须在此文件中编写，不建议直接修改cmpxxxItf.h文件，所有改动修改cmpxxxItf.m4文件，通过GNU M4工具生成Itf.h文件

#### 2.7.1.2 依赖头文件
依赖头文件声明当前组件需要从外界获取（导入）哪些函数。它决定了 ImportFunctions() 里具体要去获取哪些函数指针。

依赖头文件cmpxxxDep.h是由cmpxxxDep.m4生成，此文件包含组件的所有依赖项，如需要描述依赖其它组件的函数，这样才能在组件中调用其它组件函数API。不建议直接修改cmpxxxDep.h文件，所有改动修改cmpxxxDep.m4文件，通过GNU M4工具生成Dep.h文件

### 2.7.2 源文件
每个组件至少应包含以下函数：ComponentEntry()， ExportFunctions()、ImportFunctions()和HookFunction()

#### 2.7.2.1 ComponentEntry
是每个组件的中心入口函数，在Runtime启动时由组件管理器调用，组件会向组件管理器注册三个函数指针ExportFunctions（）、ImportFunctions（） 和 HookFunction（）

```c
DLL_DECL int CDECL ComponentEntry(INIT_STRUCT *pInitStruct) 
/* Used to exchange function pointers between component manager and components. 
Called at startup for each component. 
pInitStruct: IN Pointer to structure with: 
pfExportFunctions OUT Pointer to function that exports component functions 
pfImportFunctions OUT Pointer to function that imports functions from other components 
pfGetVersion OUT Pointer to function to get component version 
pfRegisterAPI IN Pointer to component manager function to register a api function 
pfGetAPI IN Pointer to component manager function to get a api function 
pfCallHook IN Pointer to component manager function to call a hook function 
Return ERR_OK if library could be initialized, else error code 
*/ 
{ 
    pInitStruct->CmpId = COMPONENT_ID; 
    pInitStruct->pfExportFunctions = ExportFunctions; 
    pInitStruct->pfImportFunctions = ImportFunctions; 
    pInitStruct->pfGetVersion = CmpGetVersion; 
    pInitStruct->pfHookFunction = HookFunction; 
    pInitStruct->pfCreateInstance = CreateInstance; 
    pInitStruct->pfDeleteInstance = DeleteInstance; 
    s_pfRegisterAPI = pInitStruct->pfCMRegisterAPI; 
    s_pfGetAPI = pInitStruct->pfCMGetAPI; 
    s_pfCallHook = pInitStruct->pfCMCallHook; 
    s_pfCreateInstance = pInitStruct->pfCMCreateInstance; 
    return ERR_OK; 
}
```

    DLL_DECL（导出可见性）：解决的是“能不能看到”的问题。在 Windows 下，它会被展开为 __declspec(dllexport)，表示这个函数是动态链接库对外暴露的符号。

    CDECL（调用约定）：解决的是“怎么去调用”的问题。规定了参数如何入栈、谁清理栈内存。


#### 2.7.2.2 ExportFunctions
在系统启动时调用，通知组件管理器EXP_xxx宏导出的函数，EXPORT_STMT宏在接口文件中定义

```c
static int CDECL ExportFunctions(void) 
/* Export function pointers as api */ 
{ 
    /* Macro to export functions */ 
    EXPORT_STMT; 
    return ERR_OK; 
}
```

#### 2.7.2.3 ImportFunctions
在系统启动时调用。用于从组件管理器中获取函数指针，IMPORT_STMT宏在依赖文件中定义
```c
static int CDECL ImportFunctions(void) 
/* Get function pointers of other components */ 
{ 
    /* Macro to import functions */ 
    IMPORT_STMT;
    return ERR_OK;
}
```

    EXPORT_STMT是导出语句集合，IMPORT_STMT是导入语句集合，EXPORT_STMT 宏在接口文件中定义（cmpxxxItf.h）MPORT_STMT 宏在依赖文件中定义（cmpxxxDep.h）

    编译时，GNU M4 工具会读取 .m4 文件，自动生成 cmpxxxItf.h 文件。在这个生成的头文件里，M4 工具会定义：
    #define EXPORT_STMT \
    EXP_Add; \
    EXP_Sub; \
    EXP_Mul;

    同理，cmpxxxDep.m4 经过 M4 工具处理后，会在 cmpxxxDep.h 里定义：
    #define IMPORT_STMT \
    GET_Add; \
    GET_Sub;

#### 2.7.2.4 HookFunction
当相关的钩子触发时，组件管理器会调用此函数，可以在此处做一些组件的初始化，周期调用，退出等操作
```c
/*Example for a Hook function */
static int CDECL HookFunction(unsigned long ulHook,unsigned long ulParam1,unsigned long ulParam2)
{
    switch(ulHook)
    {
        case CH_INIT_SYSTEM;
            break;
        case CH_INIT:
            break;
        case CH_INIT_DONE:
            break;
        case CH_COMM_CYCLE:
            break;
        case CH_EXIT_COMM:
            break;
        case CH_EXIT_TASKS:
            break;
        case CH_PRE_EXIT:
            break;
        case CH_EXIT:
            break;
        case CH_EXIT_SYSTEM:
            break;
        default:
            break;
    }
    return 0;
}
```
CH_INIT_XXX代表组件的初始化，由上至下顺序执行，可以在此处做一些组件功能初始化；CH_COMM_CYCLE是周期性执行，每10MS进入一次，优先级最低的钩子，可以在此处做一些周期计算但优先级不高的事情；CH_EXIT_XXX组件的退出钩子，由上至下顺序执行，可以在此处做一些组件资源释放操作；

#### 2.7.2.5 组件特定接口实现
除了通用接口(对所有组件来说基本相同)之外，每个组件还有一个特定于组件的实现。必须实现基于接口描述导出的函数。此外，还可以实现纯内部函数。虽然通用接口由组件管理器管理，但实际功能由组件实现

# 三、什么是Runtime

Codesys中Runtime可以简单理解为Runtime是运行在操作系统中的一个进程，在这个进程中，可以执行用户编写的程序(梯形图、ST语言、以及其它语言等)。

    注：实际上codesys Runtime也可以部署在没有操作系统的嵌入式平台上。

在PLC嵌入式系统中，传统的PLC一般只运行一个程序就是周期扫描任务。【用户程序 App】是被【周期扫描任务】执行的一部分。

![PLC程序](../../../img/codesys/PLC程序.png)

在上图中，只有一个 App，因为大部分的上位机软件不允许存在多个应用程序。从宏观上看，【周期扫描任务】处理内容主要分为 3 个阶段：

![周期扫描任务](../../../img/codesys/周期扫描任务.png)

到了基于 PC 的平台，PLC 的本质没有变，仍然是上图这三个阶段。

不过在 Linux 操作系统中，除了 Runtime 所属的程序之外(就是 CodesysControl 进程)，还会同时运行着多个其它程序，例如：各种系统服务程序、运控算法程序、视觉算法程序等等。

因为在 PC 平台中，大部分都是有多个 CPU 核心，这样就可以真正的并行来执行很多个程序。

![多个程序运行](../../../img/codesys/多个程序运行.png)

在上图中，用户写的程序可以有很多个（App1，App2，AppN），这些程序是用户在上位机开发环境中（即：IDE）使用梯形图、ST等语言编写的。编译之后被下载到下位机中，然后被 Codesys Runtime 来加载到内存中执行。

codesys runtime可以完成以下主要任务：

![codesys主要任务](../../../img/codesys/codesys主要任务.png)

