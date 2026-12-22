# 一、设备说明

两台XSM700-H，且都已经配置好了Codesys冗余环境

接线方式：

![接线方式](../../../../img/codesys/冗余/接线方式.png)

# 二、Codesys IDE下配置双主站冗余

## 2.1 首先创建冗余配置

![创建冗余配置](../../../../img/codesys/冗余/创建冗余配置.png)

## 2.2 在冗余配置下分别设置PLC的通讯设置

分别点击冗余状态界面下顶部的设置路径PLC 1 通讯设置和路径PLC 2 通讯设置 按钮。

![分别设置PLC路径](../../../../img/codesys/冗余/分别设置PLC路径.png)

在窗口内选择目标PLC。
![选择目标PLC](../../../../img/codesys/冗余/选择目标PLC.png)

配置后的结果如下：
![冗余配置后的结果](../../../../img/codesys/冗余/冗余配置后的结果.png)

## 2.3 进行冗余设置
在冗余设置界面内，首先配置冗余链接，也就是两台PLC进行冗余通讯的IP地址。

其次配置冗余任务。
![进行冗余设置](../../../../img/codesys/冗余/进行冗余设置.png)

然后点击顶部的写入按钮，冗余设置内容就同时写入到了两台PLC当中。

## 2.4 可以查看PLC系统内容codesys配置文件

在我们写入了冗余设置之后，可以在PLC系统的CODESYSControl.cfg文件中查看配置的结果：

PLC1中的配置文件如下：

![PLC配置文件](../../../../img/codesys/冗余/PLC配置文件.png)

PLC2中的配置文件如下：

![PLC2配置文件](../../../../img/codesys/冗余/PLC2配置文件.png)

## 2.5 进行示例测试

PLC示例程序：使用这个示例程序需要库管理器中安装Redundancy冗余库

```js
PROGRAM PLC_PRG
VAR
    // --- 冗余状态诊断 ---
    sReduState      : RedundancyState;  // 冗余状态结构体（信息包）。GetRedundancyState 会将底层组件的完整状态（包括角色、对端信息等）填充到此变量中。
    bGetStateOk     : BOOL;             // 读取状态函数的执行结果。注意：TRUE 仅代表“读取”动作成功，并不直接等同于系统健康或处于 Active 状态。
    sStateText      : STRING(50);       // 用户友好的状态文本，便于在可视化界面中直观显示当前 PLC 的角色和状态。
    
    // --- 角色判断标志位 ---
    bIsActive       : BOOL;             // 主 PLC 标志。为 TRUE 时，代表当前 PLC 拥有总线控制权，负责实际输出。
    bIsStandby      : BOOL;             // 备 PLC 标志。为 TRUE 时，代表当前 PLC 正在热备，数据同步正常，随时准备接管。
    bIsStandalone   : BOOL;             // 独立运行标志。为 TRUE 时，代表当前 PLC 未能建立冗余连接，正在单机运行。
    
    // --- 控制与同步 ---
    bSwitchToActive : BOOL;             // 手动强制切换为主机（仅调试用，生产环境需谨慎）。
    bSwitchToStandby: BOOL;             // 手动强制切换为备机（仅调试用）。
    nMyData         : INT;              // 模拟的过程数据。在主 PLC 中累加，并通过冗余通道自动同步给备 PLC。
	nMyStaticData   : INT;              // 模拟的过程数据，不会进行累加，通过冗余通道自动同步给备 PLC。
    bTriggerSync    : BOOL;             // 手动触发一次性数据同步的标志位。
    
    // --- 调试观察 ---
    nCycleCounter   : INT;              // 仅在 Active 状态下累加的看门狗计数器，用于观察主备切换效果。
END_VAR


// ============================================================
// 1. 读取当前冗余状态并解析
// ============================================================
// 【函数详解：GetRedundancyState】
// 作用：读取底层冗余组件的当前状态，并填充到 sReduState 结构体中。
// 参数：需要传入 RedundancyState 结构体变量的地址（使用 ADR() 操作符）。
// 返回值：BOOL。TRUE 表示成功读取，FALSE 表示读取失败（如组件未正常工作、离线等）。
bGetStateOk := RDCY.GetRedundancyState(ADR(sReduState));

IF bGetStateOk THEN
    // 【枚举详解：eRedundancyState】
    // 这是 RedundancyState 结构体中最关键的成员，指明了系统当前所处的精确状态。
    // 不同状态对应不同的底层行为（如总线激活/未激活），直接影响程序逻辑。
    CASE sReduState.eRedundancyState OF
        // 主运行状态：冗余同步正常，现场总线已激活，正在控制实际输出。
        RDCY.STATE.RS_CYCLE_ACTIVE:
            sStateText := 'ACTIVE (主)';
            bIsActive := TRUE;
            bIsStandby := FALSE;
            bIsStandalone := FALSE;
            
        // 热备状态：冗余同步正常，但现场总线未激活，处于待命接管状态。
        RDCY.STATE.RS_CYCLE_STANDBY:
            sStateText := 'STANDBY (备)';
            bIsActive := FALSE;
            bIsStandby := TRUE;
            bIsStandalone := FALSE;
            
        // 独立运行状态：未与对端 PLC 同步，正在单机运行。通常意味着网络断开或对端未启动。
        RDCY.STATE.RS_CYCLE_STANDALONE:
            sStateText := 'STANDALONE (独立)';
            bIsActive := FALSE;
            bIsStandby := FALSE;
            bIsStandalone := TRUE;
            
        // 同步中：正在建立连接或交换数据，处于过渡阶段。
        RDCY.STATE.RS_SYNCHRO:
            sStateText := 'SYNCHRONIZING (同步中)';
            
        // 同步故障：在同步阶段发生错误，同步失败。可能由超时或网络问题引起。
        RDCY.STATE.RS_SYNCHRO_ERROR:
            sStateText := 'SYNC ERROR (同步故障)';
            
        RDCY.STATE.RS_NO_LICENSE:  // 注意：这里的拼写是 LICENSE（C），不是 LICENCE（CS）
    		sStateText := 'NO LICENSE (无许可证)';
            
        // 循环故障：在主运行模式下发生了现场总线错误。
        RDCY.STATE.RS_CYCLE_ERROR:
            sStateText := 'CYCLE ERROR (循环故障)';
            
        // 启动中：系统初始状态，正尝试与对端同步。
        RDCY.STATE.RS_START:
            sStateText := 'STARTING (启动中)';
            
        // 仿真模式：未正确配置时，以独立、非同步的方式运行。
        RDCY.STATE.RS_SIMULATION:
            sStateText := 'SIMULATION (仿真)';
            
    ELSE
        sStateText := 'UNKNOWN STATE';
    END_CASE;
ELSE
    // 读取失败时（bGetStateOk = FALSE），安全起见，将所有角色标志复位。
    sStateText := 'READ STATE FAILED';
    bIsActive := FALSE;
    bIsStandby := FALSE;
    bIsStandalone := FALSE;
END_IF

// ============================================================
// 2. 核心控制逻辑（仅限 Active 状态执行）
// ============================================================
// 【冗余编程核心思想】：必须使用 bIsActive 作为互锁条件，确保核心控制逻辑（如驱动阀门、电机）只在主 PLC 上执行，避免主备同时输出导致冲突。
IF bIsActive AND NOT bIsStandalone THEN
    // --- 此代码块仅在主 PLC 中执行 ---
    nCycleCounter := nCycleCounter + 1;
    nMyData := nMyData + 1;
    
	// 处理“手动切换为主机”的请求
	// 注意：这个函数通常是放在 ELSE 分支（即 Standby 状态下）调用才有效。
	IF bSwitchToActive AND NOT bIsActive THEN  // 只有当前不是主机时，才允许发起“夺取控制权”的请求
		bSwitchToActive := FALSE;
		// 调用官方库函数强制切换到 Active
		// 注意：根据你工程的库引用情况，可能需要加 RDCY 前缀，也可能直接写 SwitchToActive
		RDCY.SwitchToActive(); 
	END_IF
    
	ELSE
		// --- 非 Active 状态（Standby 或 Standalone）的处理逻辑 ---
		// 热备 PLC 通常无需在此执行写操作，因为数据通过底层自动同步。
		// 可在此添加仅用于备机的逻辑（如点亮 HMI 指示灯）。
		
END_IF

// 处理“手动切换为 Standby”的请求（调试用）
IF bSwitchToStandby AND bIsActive THEN // 仅允许当前主机主动降级
    bSwitchToStandby := FALSE;
    // 同样，具体函数名需查阅库文档。
    RDCY.SwitchToStandby();
END_IF

// ============================================================
// 3. 按需触发一次性数据同步（非必需）
// ============================================================
// 【函数详解：RedundancySynchronizeData】
// 作用：手动触发一次全局数据同步，将注册在冗余区域中的数据从当前 PLC 复制到对端。
// 适用场景：修改了关键配方参数等需要立即同步的事件，作为自动同步的补充。
// 说明：主站和备站均可调用此函数。
IF bTriggerSync THEN
    bTriggerSync := FALSE;
    // 调用此函数会立即执行一次数据同步。
    RDCY.RedundancySynchronizeData();
END_IF
```

将这个程序烧录到PLC1当中，由于此前设置了冗余配置，PLC2会自动同步PLC1的程序，因此不需要切换连接到PLC2下再进行烧录。

登录到PLC1中后运行程序：

此时PLC1的状态为主动、PLC2的状态为待机（要显示状态不要忘记点左上角的绿色刷新按钮）：

![运行时冗余状态](../../../../img/codesys/冗余/运行时冗余状态.png)

然后设置nMyStaticData值为579。
![PLC1显示信息](../../../../img/codesys/冗余/PLC1显示信息.png)

然后切换登录到PLC2中查看nMyStaticData和nMyData的值是否与PLC1同步（切换登录直接退出原先登录的设备，重新扫描选择设备后登录运行即可，记得在冗余状态界面点击绿色刷新按钮，否则设备依然再连接中无法切换设备）：

![PLC2显示信息](../../../../img/codesys/冗余/PLC2显示信息.png)

可以看到PLC2的状态为备机，且nMyStaticData值和nMyData值都与PLC1进行了同步（这里nMyData的值由于系统内一直在自增，我观看这个值的时候已经过去三四分钟了，所以与之前PLC1中的数值相差较大）



