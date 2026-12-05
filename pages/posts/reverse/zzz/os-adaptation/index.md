---
title: 正式版适配：把 OS 私服的偏移表搬到国服
date: 2026-12-05T11:16:00+08:00
categories:
  - 逆向研究
tags:
  - RE
  - ghostwritten-by-AI
---

> 本文是逆向研究笔记的公开版。
>
> **时效声明**：文中那 12 项 RVA 仅对 CN 3.3.0 构建有效。3.4 的换代理性验证已确认常数全部重洗——这些地址在 3.4 上全部失效，请勿直接套用。

## 第0节 为什么要适配

社区那套私服支持的是国际服和测试服。国服正式版不在支持面里。

要做的事是：**把 OS 3.3.0 的偏移表搬到 CN 3.3.0 上。**

同一个版本号、同一个游戏，两个客户端的 `GameAssembly.dll` 是两个不同的二进制。同名函数在不同的地址上。

## 第1节 客户端补丁的 offsets 表是什么

客户端补丁的 `offsets.zon` 是一张编译期嵌入的表，12 项 RVA。它是补丁的"地图"——补丁要在哪些地方下 hook、读哪些全局变量，全靠这张表。

`offsets.zon` 是编译期 `@import` 进去的，所以**不能复用现成的 dll，必须重编**。这就是"适配"这个词的实际含义：出一份新的 zon，重新构建。

## 第2节 十二项 RVA

CN 正式版的这张表已经产出，12 项：

```text
IsLoadMHYBase                    0xCE7250
Marshal::PtrToStringAnsi         0x1D2BBF70
SetLoginSettingByJson            0x1E084B00
LoadFileDelegate::Invoke         0x1D33F450
sdk_rsa_keys                     0x55A2828 / 0x55A2830 / 0x55A2840
crypto_str                       0x55CDCC8
DeviceFPManager::GetDeviceFP     0x1EF32BB0
static_table                     0x51450D8
RSA::Create                      0x1E0E1B60
RSA::FromXmlString               0x1E0E1E50
PublicRsaKey                     0x36918     （statics 字段偏移）
dither_alpha_strings             0x55AF438 / 0x55AF440
```

`IsLoadMHYBase` 是 hook 的落点；`SetLoginSettingByJson`、`LoadFileDelegate::Invoke`、`GetDeviceFP` 是三个被替换的函数；`sdk_rsa_keys` / `crypto_str` / `PublicRsaKey` 是要改写的数据。

## 第3节 pmatch：归一化之后才匹配得上

OS 和 CN 同版本的 `GameAssembly.dll`，约 **45% 的字节相同**。这个数字看着还行，但直接按字节匹配会失败——因为剩下的 55% 里，有大量"结构相同但立即数不同"的地方。

`pmatch.py` 的做法是**归一化**：把 RIP 相对寻址、rel32 调用目标、映像内的立即数都掩掉，只保留语义立即数。然后按函数做字节模式匹配。

为什么必须掩掉这些？因为 il2cpp 的 metadata-usage 立即数会跨端漂移——同一个用法，两边的下标不一样。SDK 层要匹配，得用"更松"的多 mask。

## 第4节 referencer 链：数据槽位怎么找

函数好匹配（形状一样），数据槽位难匹配——一个全局变量的地址，在两边完全不同。

做法是走 **referencer 链**：

```text
OS 端：扫 rip-rel 引用 → 找到引用这个数据的函数
     → 把这个函数匹配到 CN 端
     → 在 CN 端同一个指令位置读 disp
```

也就是不直接匹配数据，而是匹配"谁在用这个数据"，然后从使用者身上读出 CN 端的地址。

还有一条：**委托模板字节全同，不可分**。多个委托的代码一模一样，匹配器分不出谁是谁。这种情况必须走调用方链——看谁调用它。

## 第5节 拿到 OS 的 GameAssembly

匹配需要 OS 端的二进制。来源是官方启动器 API：

```text
https://sg-hyp-api.hoyoverse.com/hyp/hyp-connect/api/getGamePackages?game_ids[]=U5hbdsT9W7&launcher_id=VYTpXlbWo8
```

`pre_download` 里是 3.3.0，10 片 VolumeZip，共 82.6GB，阿里 OSS 无鉴权。

但只需要 `GameAssembly.dll` 一个文件。所以用 HTTP range 做选择性下载：

```text
zip64 中央目录在 .010 片的尾部
GameAssembly 条目：method 8（deflate）
  csize 198,542,540
  usize 551,443,760
  lho   0xAC90A1
⇒ 下载约 199MB 即可
```

82.6GB 里的 199MB。`fetch_os_ga.py` 干这件事。

## 第6节 两条备选路线

如果匹配走不通，还有两条路。

**路线 A：metadata 静态解码。** 就是原神那套管线——找 header 全局（25,391 处引用）、逐字段解掩码。风险是：如果 methodPointers 缺席，就拿不到方法 RVA。

**路线 B：运行时 dump。** `GracefulDumper` 走的是这条路，但它被反作弊拦：`CreateRemoteThread` / `VirtualAllocEx` / `ReadProcessMemory` 全部 `err=5`。

原神那边的经验是，唯一活着的通道是提权的 `SetWindowsHookEx(WH_GETMESSAGE)`。这条路在这边还没试。

## 第7节 收获

**跨端移植的核心是归一化。** 45% 字节相同这个数字，只有在掩掉"必然不同"的部分之后才有意义。掩什么、留什么，是这一步的工艺。

**数据不匹配就匹配它的使用者。** referencer 链是个很实用的思路：数据本身没有形状，但"谁在读它"有形状。

**能只下一小部分就别下全部。** 82.6GB 里的 199MB，靠的是读 zip64 的中央目录然后做 range 请求。这种"只取需要的"的做法，在面对大文件时值得先想一遍。
