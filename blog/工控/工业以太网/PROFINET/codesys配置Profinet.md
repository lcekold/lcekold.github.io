# 一、添加设备

按照下图中的顺序添加设备类型：首先添加Ethernet设备->添加PN_Controller设备
![添加设备](../../../../img/profinet/添加设备.png)

添加完设备后记得进行登录，从而让codesys识别设备信息。

然后再Ethernet设备页内选择网络接口，选择与profinet从站所连接的那个网口接口。
![选择网络接口](../../../../img/profinet/选择网络接口.png)

然后设置默认从站IP参数，从站会从第一个IP地址~最后一个IP地址之间自动分配IP。

![设置默认从站IP参数](../../../../img/profinet/设置默认从站IP参数.png)

然后通过扫描设备的方式添加从站，记得点击Auto-IP自动配置写入IP地址

![扫描设备添加从站](../../../../img/profinet/扫描设备添加从站.png)

# 二、编写PLC程序

```js
PROGRAM PLC_PRG
VAR
    // ================= 1. 映射到 I/O 模块的变量 =================
    // 对应 lfp3_1 (XF-E16X 数字量输入) 的两个字节通道
    byIn_X0_7       : BYTE;     // 映射至 Input Data (CH 0_7)
    byIn_X8_15      : BYTE;     // 映射至 Input Data (CH 8_15)
    
    // 对应 lfp3_2 (XF-E16Y 数字量输出) 的两个字节通道
    byOut_Y0_7      : BYTE;     // 映射至 Output Data (CH 0_7)
    byOut_Y8_15     : BYTE;     // 映射至 Output Data (CH 8_15)
    
    // 对应 lfp3_3 (XF-E1HSC 高速计数) 的过程数据
    diHscCountVal   : DINT;     // 映射至 当前计数值 (输入)
    wHscCtrlWord    : UINT;     // 映射至 控制字 (输出，用于在抓包中产生Slot3有效载荷)
    diHscPresetVal  : DINT;     // 映射至 预设值 (输出)

    // ================= 2. 抓包与调试控制变量 =================
    iTestMode       : INT := 0;         // 测试模式: 0=流水灯, 1=递增帧序号(测丢包), 2=输入回环(测延迟)
    tStepTime       : TIME := T#200MS;  // 流水灯/计数变化间隔 (可在线修改为 T#10MS 等)
    bTogglePattern  : BOOL := FALSE;    // TRUE时发送 16#55AA / 16#AA55 交替特征码
    
    // ================= 3. 内部状态与监控变量 =================
    fbStepTimer     : TON;              // 节拍定时器
    wIn_All         : WORD;             // 合并后的 16 位输入状态
    wOut_All        : WORD := 16#0001;  // 合并后的 16 位输出状态
    uiFrameSeq      : UINT := 0;        // 递增序列号 (用于模式1抓包分析)
    bFlipFlag       : BOOL;             // 交替翻转标志
END_VAR
```

```js
// 1. 组合 16 位输入状态，方便在线监控
wIn_All := SHL(BYTE_TO_WORD(byIn_X8_15), 8) OR BYTE_TO_WORD(byIn_X0_7);

// 2. 节拍定时器（用于控制输出数据变化频率）
fbStepTimer(IN := NOT fbStepTimer.Q, PT := tStepTime);

// 3. 根据测试模式生成 PROFINET 输出载荷
CASE iTestMode OF
    0: // 【模式 0：16位流水灯】—— 适合肉眼观察 Y0~Y15 灯效 & 抓包定位字节位置
        IF fbStepTimer.Q THEN
            IF bTogglePattern THEN
                // 发送 0x55AA / 0xAA55 交替特征码，便于在十六进制报文中定位
                bFlipFlag := NOT bFlipFlag;
                IF bFlipFlag THEN
                    wOut_All := 16#55AA;
                ELSE
                    wOut_All := 16#AA55;
                END_IF;
            ELSE
                // 单灯循环左移 (0x0001 -> 0x0002 -> ... -> 0x8000)
                IF (wOut_All = 16#0000) OR (wOut_All = 16#8000) THEN
                    wOut_All := 16#0001;
                ELSE
                    wOut_All := SHL(wOut_All, 1);
                END_IF;
            END_IF;
        END_IF;

    1: // 【模式 1：递增序列计数器】—— 适合 Wireshark 统计周期稳定性与是否丢包
        IF fbStepTimer.Q THEN
            uiFrameSeq := uiFrameSeq + 1;
            wOut_All := UINT_TO_WORD(uiFrameSeq);
        END_IF;

    2: // 【模式 2：输入直通输出回环】—— 短接 X0 触发 Y0，用于测量主从站往返延迟 (RTT)
        wOut_All := wIn_All;

ELSE
    wOut_All := 16#0000;
END_CASE;

// 4. 拆分 16 位输出字到 lfp3_2 (XF-E16Y) 的高低字节
byOut_Y0_7  := WORD_TO_BYTE(wOut_All AND 16#00FF);
byOut_Y8_15 := WORD_TO_BYTE(SHR(wOut_All, 8) AND 16#00FF);

// 5. 给 lfp3_3 (XF-E1HSC) 写入特征数据，确保第3槽位在抓包报文中也有非零载荷
diHscPresetVal := UINT_TO_DINT(uiFrameSeq) + 16#12340000;
IF bFlipFlag THEN
    wHscCtrlWord := 16#0001;
ELSE
    wHscCtrlWord := 16#0000;
END_IF;
```