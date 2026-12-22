# 一、CmpLog
```js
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
```

结合你提供的配置文件（`CODESYSControl.cfg` 中的 `[CmpLog]` 段），这就完全解释了你之前看到的那段 XML 日志是怎么来的了。

**这组配置信息，就是 PLC 在启动时读取并生成你上一张图里那段 XML 报文的“源头”。**

下面我逐行帮你解析这段配置的实际含义，以及它和之前截图里的细微出入：

### 📝 配置参数逐行解析

*   **`Logger.0.Name=PlcLog`**
    指定了该日志记录器的名称为 `PlcLog`。这是 CODESYS 控制器主日志的默认名称。
*   **`Logger.0.Enable=1`**
    开启该日志记录器。
*   **`Logger.0.MaxEntries=200000`**
    日志条数上限设为 20 万条。一旦达到这个数量，最旧的日志就会被覆盖。
    *(💡 **注意**：你上一张截图中 XML 显示的 `MaxEntries` 是 `100000`。这说明截图里的那段 XML 可能是系统默认记录器的输出，或者是你修改配置文件前留下的旧日志。)*
*   **`Logger.0.MaxFileSize=3000000`**
    单个日志文件的最大容量为 3,000,000 字节（约 3MB）。
*   **`Logger.0.MaxFiles=3`**
    最多保留 3 个日志文件。结合上一条，这意味着磁盘上最多占用 3MB × 3 = 9MB 的空间用于存日志（通常会命名为 `PlcLog.log`，`PlcLog_1.log` 等循环覆盖）。
*   **`; SysOutBackend:` 和 `Logger.0.Backend.0.ClassId=0x0000010B`**
    **后端输出 1（控制台/IDE输出）**：`SysOutBackend` 表示将日志输出到标准输出流。这就是为什么你可以在 CODESYS IDE 的“日志”窗口或者控制台里实时看到这些报错信息。
*   **`; SysFileBackend:` 和 `Logger.0.Backend.1.ClassId=0x00000104`**
    **后端输出 2（文件存储）**：`SysFileBackend` 表示同时将日志写入物理存储介质（如 PLC 的 SD 卡或内部 Flash）。这保证了即使断电，你也能调取历史日志。
*   **`;Logger.0.Filter=0xFFFFFFFF`**
    这里前面加了分号 `;`，代表**被注释掉了**（不生效）。
    因为没有自定义过滤器，系统启用了**默认的过滤级别**（这就解释了为什么 XML 日志中出现了 `0x0001002f` 这个默认的 Filter 值）。如果去掉分号并设为 `0xFFFFFFFF`，意味着所有类型的日志（包括极其微小的调试信息）都会被记录，这会产生大量垃圾数据，通常不建议开启。

---

### ⚙️ 这个配置是如何运作的？

1.  **上电加载**：PLC 上电启动时，底层系统（CmpLog 组件）会读取这段 `.cfg` 配置文件。
2.  **生成配置日志**：为了证明自己正确理解了配置，系统会将读取到的参数转化为你上一张截图里看到的 XML 格式（`<logoptions>...`），并作为第一条日志记录进去。
3.  **启动后端**：启动 `SysOutBackend`（让你在编程软件里看到）和 `SysFileBackend`（写进硬盘里）。

### 🔍 关于你之前报错的建议
你之前遇到的 `RTC diagnosis error`（实时时钟报错），由于你配置了 `SysFileBackend`，这个错误**一定**被保存在了你的 PLC 硬盘里。
你可以通过 FTP 工具或者 CODESYS 的文件读取功能，去 PLC 的系统目录（通常在 `/var/log/` 或 `PlcLogic` 附近）找到这个 `PlcLog` 文件。把它下载下来用文本编辑器打开，看看在 `3:15:36` 出现 RTC 报错的前后几毫秒，有没有其他硬件初始化失败的记录，这能帮你精准定位是电池没电了还是驱动出了 Bug。


# 