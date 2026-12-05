---
title: mhypbase 和 0x3B 蓝屏
date: 2026-12-05T11:15:00+08:00
categories:
  - 逆向研究
tags:
  - RE
  - ghostwritten-by-AI
---

> 本文是逆向研究笔记的公开版，具体地址和驱动名已隐去，只保留结构、数字和方法论。

## 第0节 两个看起来无关的问题

一是：私服会话里反作弊到底跑没跑？

二是：调试的时候机器蓝屏了两次，stop code `0x3B`。

查到最后，这两个问题是同一件事的两面。

## 第1节 mhypbase 是什么

`mhypbase.dll`，26,714,088 字节，导出表里只有一个函数：`Initialize`。

它是 **反作弊的用户态 agent 本体**。

PDB 路径留在二进制里：`E:\P4\security_35.85_2025.8.001_rel_nap\project\basesec\result\x64\Release\mhypBase.pdb`。Perforce 的 `security` 主线，`nap` release。

## 第2节 它也有保护节，但装甲是反的

`mhypbase.dll` 里有 13.66MB 的保护节，三段式结构和 `GameAssembly.dll` 同构。但**装甲方向相反**：

```text
GameAssembly.dll   表主导（92,358 条目录）+ 2MB 代码 + 异常表
mhypbase.dll       代码主导（13.1MB 混淆代码）+ 0.27MB 寄生表
```

异常目录（dir[3]）整块嵌在段尾，末端切齐段边界，23,389 条：23,017 条指向 `.text`，372 条指向保护节。

**`.pdata` 是纯诱饵。** 它有 23,017 条——和权威表的条数一模一样——但三元组**零重叠**。这是一张影子表，长得像真的，数也对得上，内容全不对。

转移指纹是同族的（`pushfq` 约 51k 次、`popfq` 约 48k 次），但拓扑相反：`GameAssembly.dll` 是 1,487 个站点收敛到 10 个热点，`mhypbase.dll` 是约 547 个逐函数入口。

## 第3节 能力面

从 import 和字符串看，它干这些事：

**装驱动。** `CreateServiceW` / `StartServiceW`，路径在系统驱动目录。

**验签。** `WinVerifyTrust`、`CryptCATAdmin*`、CRYPT32。

**加密 IOCTL。** `DriverDataCrypt` / `IoRequest`、`NtDeviceIoControlFile`。

**反调试。** `NtSetInformationThread`（HideFromDebugger）、`NtCreateDebugObject`。

**指纹。** SMBIOS、MAC、WMI，`VBox` / `Xen` / `TCPA` 这些虚拟机特征串。

**内存完整性。** LIEF，`SecBodyMemoryBytecodeReport`。

**其它。** 4 路 antitamper 心跳、`DetectSendInput`、反截屏（BitBlt / DXGI）、MiniDump、libcurl / OpenSSL / DTLS heartbeat。

和 `GameAssembly.dll` **零静态接线**——互不 import，全字符串零命中。

## 第4节 蓝屏

两次蓝屏：

```text
11-26 02:04
11-30 00:15
```

都是 `param1 = c0000005`（访问违例）。faulting RIP 的低位两次都是 `cd7e`——**同一条指令**，确定性复现。

内核态空指针解引用。

**不是反作弊处决。** 主动执法会用自定义的 stop code，不会用 `c0000005` + `0x3B` 这种"程序崩了"的样子。

## 第5节 归因

看两次崩溃时在场的驱动：

```text
11-26   反作弊的驱动 7 处 + ACE 4 + ACE-ADVT 2
11-30   HYP 4 处，ACE 全家 0 处
```

唯一两次都在场的是反作弊的内核驱动。ACE 被反证排除。

这里推翻了一个之前的假设："私服不调起 HYP"。11-30 那次就崩在私服会话里，`MmUnloadedDrivers` 里有 HYP 成对的两条，size 约 `0x3ea000`（磁盘上 4,063,424 字节）。

`HYP.sys` 自己也带保护节（熵 7.73），imports 里有 `ObRegisterCallbacks`、三类 notify、`ZwTerminateProcess`、`KeBugCheckEx`、`KeStackAttachProcess`。

结论：**0x3B 空指针 = 驱动写得烂，不是反作弊处决。**

## 第6节 装载方没钉死

`mhypbase.dll` 是谁加载的？静态上穷举了候选，没钉死：

```text
bootstrap（Rust stub）  >  游戏 exe  >  内核投递
```

有一个相关的实证：私服环境下 `mhypbase` 和内核驱动都**不加载**（`sc query` 显示 STOPPED，`OpenProcess` 直接通）。所以"私服零反作弊"是实测过的。

## 第7节 卡点

- 故障 RIP 所属的模块，从 triage dump 定不了名（模块表不完整）。
- 没装 WinDbg，`!analyze -v` 没跑。
- HYP 的唤起源没定位。
- mtime 有疑点，但 mtime 不能证明在场的是哪个版本。

## 第8节 收获

**"两次崩在同一条指令"是强信号。** 随机崩溃不会两次都落在同一个 RIP 低位。确定性复现意味着有固定的触发路径。

**反作弊处决和程序崩溃长得不一样。** 处决会用自定义 stop code，崩溃是 `c0000005`。分清这两者，才不会把"驱动有 bug"误读成"被发现了"。

**`.pdata` 条数对得上不代表内容对。** 23,017 条对 23,017 条，三元组零重叠——这是专门做给人看的诱饵。任何"条数吻合"的证据都要往下追一层。
