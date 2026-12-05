---
title: 审计变成了协议文档：Dollhouse.Server.dll
date: 2026-12-05T12:14:00+08:00
categories:
  - 逆向研究
tags:
  - RE
  - ghostwritten-by-AI
---

> 本文是逆向研究笔记的公开版，具体路由和字段已隐去，只保留结构和方法论。

## 第0节 一份审计报告的意外用途

做 .NET payload 审计的时候，目标是"看看这 60MB 里有没有可疑的东西"。

结果最重要的产出不是"有没有恶意代码"，而是：**`Dollhouse.Server.dll` 反编译出来，就是完整的授权服务器实现。**

而这份实现，后来成了整个协议逆向的**主基准**。

## 第1节 三个业务程序集

.NET bundle 里 322 个条目，业务程序集只有三个：

```text
Dollhouse.dll           24 KB     主程序
Dollhouse.Core.dll      4,385 行  核心
Dollhouse.Server.dll    2,747 行  服务端
```

全部是可读 IL，无混淆。ILSpy 直接还原出带原始命名和字符串的 C#。

`Dollhouse.Server.dll` 那 2,747 行，就是一个用 ASP.NET Core 写的本地授权服务器。

## 第2节 它是什么

服务器只监听 `127.0.0.1:7900`，Kestrel + HTTPS（TLS 1.2/1.3），**没有 `0.0.0.0` 绑定**。

共 23 条 API 路由，加一个"任意未匹配路径"的 echo/log 兜底端点，加一个 WebSocket echo。

这些路由就是后来协议规范里那 26 个端点的原型：

```text
/api/v1/license/keyset
/api/v1/license/challenge
/api/v1/license/lease
/api/v1/pakkey
/api/v1/user/login
/api/v1/accounts/...
...
```

## 第3节 协议规范的主基准

协议规范开头有一句话：

> 依据：`Dollhouse.Server.decompiled.cs`（服务端实现，**主基准**）与游戏客户端静态逆向报告（**交叉对照**）。

这句话说明了整个方法论：**两边对账。**

一边是游戏客户端——静态逆向出来的协议行为。
一边是官方服务端——反编译出来的实现。

两边一致的地方，就是"确定的事实"。两边不一致的地方，就是那七处需要实测裁决的冲突。

## 第4节 那七处不一致从哪来

回头看，那七处不一致其实很有意思，因为它们暴露了"官方实现做了额外的改造"：

**`action` 取值。** 官方要求一个固定值，游戏字面量里只有几个看起像状态名的串。说明官方实现自己改了协议语义。

**公钥编码。** 官方只认 SPKI DER，而裸机 `NCryptExportKey` 导出的是 `ECCPUBLICBLOB`。

**签名编码。** 官方按 DER 解码，`NCryptSignHash` 原生输出是裸 `r‖s`。

后两条是同一个原因：**官方实现把 `ncrypt.dll` 的 8 个导入槽重定向到了自己的运行时 DLL**，自己接管了设备密钥导出和签名格式。

这就是为什么官方能用，而直接用系统 ncrypt 就不行——除非服务端两种格式都收。

**审计发现了 `dhruntime.dll`，这个发现直接解释了协议里的两处不一致。**

## 第5节 dhruntime.dll 是什么

`dhruntime.dll` 是 **NativeAOT 的游戏内运行时**，从 `Dollhouse.Runtime` 资源里解出来的。

它是官方启动器注入到游戏进程里的原生组件，负责：

- 重定向 ncrypt 的导入
- 运行时内存补丁（`RuntimePatchPlan.ConnectionEdits`）
- 可能的 gameplay 补丁

审计报告里说它的导出名可读——因为 NativeAOT 的导出表不像托管 IL 那样被混淆。

## 第6节 一个副产品：IL 审计确认了补丁偏移

.NET 审计还顺带确认了三个 `.rdata` 补丁偏移。

`Dollhouse.Core.GameBuild` / `RuntimePatchPlan.ConnectionEdits` 的 IL 里写着三个十进制数，和静态扫描找到的三个文件偏移完全一致。

**两条独立路径给出同一组偏移**——这是最让人放心的验证。

## 第7节 收获

**审计和逆向不是两件事。** 这次"安全审计"的产出，直接变成了"协议规范"的主基准。判断一个程序可不可疑，和把它拆开看清楚，是同一个动作。

**两边的实现互相对账，比单边分析强得多。** 游戏客户端说一套，官方服务端说一套，对上的地方是事实，对不上的地方是"需要裁决的差异"。这比只逆一边、靠猜补全，可靠得多。

**一个组件的发现能解释一串差异。** `dhruntime.dll` 一出来，公钥编码和签名编码那两处不一致立刻就有解释了——不是协议怪，是官方实现自己改了格式。
