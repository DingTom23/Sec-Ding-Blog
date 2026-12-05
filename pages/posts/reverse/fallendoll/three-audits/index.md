---
title: 三份审计：一个启动器里装了什么
date: 2026-12-05T12:12:00+08:00
categories:
  - 逆向研究
tags:
  - RE
  - ghostwritten-by-AI
---

> 本文是逆向研究笔记的公开版，具体哈希和包含的密钥已隐去，只保留结构、数字和方法论。

## 第0节 起因

`DOLLHOUSEK.exe`，60,976,128 字节。

它是个启动器。但 60MB 的启动器显然不正常——里面装了什么？

围绕这个问题做了三份独立的静态审计：

1. **MemLauncher 壳分析**
2. **.NET 负载解包与托管代码审计**
3. **内嵌 Python 安装器 payload 审计**

三份合起来，把这个 60MB 的盒子彻底打开了。

## 第1节 第一层：一个落盘释放器

先说结论：**它不是进程镂空。**

镜像里确实有一套完整的 `RunPEFromMemory` 实现加 PEB `ImagePathName` 伪造，还有 `CopySections`、`ApplyRelocations` 这些 RunPE 的标准组件。

**但没有任何代码引用它。** 只有 `.pdata` 异常展开表里有记录——说明它是被编译进镜像的函数体，不是调用目标。

实际执行路径是：

```text
点击"启动游戏"
  → 把 RCDATA #3001 资源落盘为同目录的 Dollhouse.exe
  → CreateProcess(CREATE_SUSPENDED)
  → ResumeThread
  → 加入 Kill-on-Job-Close 作业对象
```

**一个落盘释放器（dropper），不是内存加载器。**

窗口上写着"MemLauncher - 内存加载启动器"，但实际行为是落盘再启动。名字和行为的错位，是这次审计最有意思的发现。

## 第2节 窗口和按钮

窗口 480×280，标题 `MemLauncher`，类名 `MemLauncherClass`。

```text
"MemLauncher  -  内存加载启动器"
"点击下方按钮启动游戏"
[启动游戏]  [官 网]  [发布页]  [退 出]
"就绪"
```

两个广告 URL 只在点击"官网"/"发布页"时用 `ShellExecuteW("open", …)` 打开。启动、成功、失败分支都不会打开。

外层壳**没有任何网络 API**。

## 第3节 第二层：RCDATA 里是个 .NET 单文件

RCDATA 资源（type=256, id=3001）的声明长度是 `0x398EE78`，内容是一个标准 .NET 11 自包含单文件应用，`Dollhouse.exe`。

这个文件本身就是标准格式：**single-file bundle v6**，322 个条目。

为了让这个判断站得住，审计做了一件很扎实的事：**用本机 .NET 10 SDK 发布了一个对照样本**（37.5MB 的可执行文件），解析它的尾部，然后逐字段对比。

| 特征 | 对照样本 | DOLLHOUSEK bundle |
| :--- | :--- | :--- |
| 头版本 | u64 = 6 | u64 = 6 |
| bundle ID | 12 字符随机串 | 12 字符随机串 |
| 头字段顺序 | depsOff/depsSize/rtOff/rtSize/flags | 完全相同 |
| 条目格式 | off,size,comp,type,nameLen,name | 完全相同 |
| 清单结束 | 恰为 EOF | payload 亦恰为 EOF |

**这是标准格式，不是自定义容器，也没有加密。**

## 第4节 322 个条目里有什么

```text
319 个托管程序集
  1 个原生 DLL
  1 个 deps.json
  1 个 runtimeconfig.json
```

但**业务程序集只有 3 个**：

```text
Dollhouse.dll
Dollhouse.Core.dll
Dollhouse.Server.dll
```

另带 BouncyCastle 2.7.0 和 Iced 1.22.0。其余 316 个是微软的 .NET 11 / ASP.NET Core 11 运行时。

三个业务程序集**全部是可读 IL，无混淆、无字符串加密**。ILSpy 直接还原出带原始命名和字符串的 C#。

## 第5节 那个"51MB 的怪异 DLL"

这是审计里最戏剧性的一个纠正。

早期切分的时候，发现 RCDATA 里有两个 PE：一个在 offset 0，另一个在中间某处。后一个看起来像"一个 51MB 的 DLL，前面带 MZ，后面跟 49.7MB overlay"。

查下来是切分造成的假象：

- 那个 PE 是 `mscordaccore.dll`（.NET DAC），真实大小 **1,471,328 字节**。
- 它是 `singlefilehost` 的 `.rsrc` 节里内嵌的正版模板资源（微软签名，`CN=.NET DAC`，版本 11.0.26）。
- 所谓"51MB"是它后面紧接的整个 .NET bundle 数据。

而且当初把某处的 DOS stub 文字误认成了 DLL 起点——那只是 DAC PE 内的 `"is program cannot be run in DOS mode"` 字符串。

**"条数/大小对得上"不等于"东西是对的"。** 切分点选错了，后面的一切分析都建在流沙上。

## 第6节 外联审计：干净的

托管代码里**没有任何遥测、回传、二次下载或更新通道**。

唯一的真实外网地址是原厂服务器——它出现在常量和内存补丁里，用来被**替换成**本地地址。程序本身不会自动连它。

唯一的 HttpClient / WinHTTP 调用，都是对本地地址的证书钉扎诊断探针。

两个广告域名不在任何托管程序集里，只以外层壳的 UTF-16 字符串存在。

## 第7节 第三层：Python 安装器

另一个同款启动器，payload 换成了 37,694,360 字节的 WiX Burn bootstrapper（Python 安装器）。

审计结论：**内嵌的 Python 安装器是 python.org 官方原件的逐字节拷贝。**

证据链很硬：

- 内嵌 payload 的 SHA-256 和官方 3.15.2 完全相同，Content-Length 也一致。
- 内嵌 bundle 的 Authenticode 签名有效，签署者 `CN=Python Software Foundation`。
- 28/28 个内嵌 payload 都有 PSF 有效签名；`core.msi` 和官方 3.15.2 的 `core.msi` SHA-256 完全一致。
- 容器 SHA-1 和 manifest 声明一致，28/28 个 payload 的 SHA-1 也一致。

还纠正了一个版本误判：**"3.14.1"不是 Python 版本**，是 WiX Burn 引擎的版本号。整个 37.7MB bundle 里 `3.14.1` 只出现一次，在 `engine.cpp` 的版本串里。真实 Python 版本是 3.15.2，官方 3.15.2 本身就是 37,694,360 字节——体积差不是"被塞了东西"。

## 第8节 三份审计的共同边界

三份报告都写了同一句话：**纯静态，未运行任何目标二进制。**

而且都明确声明了边界：

- Python payload 审计说：payload 磁盘字节干净，但外层壳会在内存里加载，"运行时是否对 bundle 做内存补丁，静态方法无法排除"。
- MemLauncher 审计说：休眠的 RunPE 代码确实存在，本构建不执行，但"如果哪天被调用"是另一回事。
- .NET 审计说：只对这次切出的两段样本负责。

**该说的边界都说清楚了。** 这比"一切正常"的结论可信得多。

## 第9节 收获

**"名字"和"行为"要分开看。** 窗口上写着"内存加载启动器"，实际是落盘释放器。镜像里有一套完整的 RunPE，但不可达。判断一个程序干什么，看调用图，不看它叫什么。

**标准格式往往不是自定义格式。** .NET single-file bundle v6 的布局，和本机 SDK 发布一个对照样本一对比，就确认了。造一个对照样本，比读一百页文档有用。

**切分点错了，全盘皆错。** 那个"51MB DLL"的误判，是因为切在了 `.rsrc` 里嵌的 DAC 上。审计里专门纠正了这一点，还给了正确的偏移和长度。

**逐字节对比是最强的证据。** Python payload 的"纯净"结论，靠的是 SHA-256 和官方文件完全一致。这种证据没有解释空间。
