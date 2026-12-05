---
title: 公开情报盘点：3.3 的 proto 早已公开
date: 2026-12-05T11:15:30+08:00
categories:
  - 逆向研究
tags:
  - RE
  - ghostwritten-by-AI
---

> 本文是逆向研究笔记的公开版。外链是公开资源，照录。

## 第0节 先查公开渠道

做这个项目之前，以为协议是最难的部分——2578 个 cmd、每个字段一个 xor key、握手要 RSA。

查完公开渠道之后发现：**3.3.0 的 wire 协议资料早就公开了，而且可以下载。**

真正稀缺的是另外两样东西。

## 第1节 公开的东西

**`prebuilt-f11e84b` 的 `generated.zig`。** 4839 个消息、2578 个 cmd、带 RSA 密钥对（modulus 从 0.3.0 起跨版本不变）、完整的握手实现。

**`zzz_packet_capture` 的 `nap.json`。** 4837 个消息、2578 个 cmd。

**`GracefulDumper`。** 走运行时反射，绕过 metadata 的静态加密。

**`kafka` / remielle master（3.4.5）。** 提供 big_scene、NPC、Hadal Zone 的响应构造逻辑。cmdid 和 xor 必须换成 3.3.0 的，**语义可以照抄**。

cmdid 的附着关系有两条独立管线交叉验证，**2578 / 2578 全对**。

## 第2节 稀缺的是语义和抓包

公开的东西里，**语义名是混淆的**（4691 / 4839 个混淆名），响应构造逻辑只有上游那套。

更关键的是：**没有任何公开的官方原始抓包。** pcap、`captured_packets.json` 都没随仓库发布。

所以这个项目的协议部分，最后还是靠自己在私服上录包完成的——私服零反作弊，cmd 号是明文。

## 第3节 三来源对拍

手上能对拍的来源有三个：

**remielle f11e84b 的 `generated.zig`。** cmd 2578/2578、name 2578/2578、共享字段 XOR 14300/14300。

**AleXu224 的 `nap.json`。** 和上面零冲突。但字段名 0/13342 相同——混淆方式不同。

**pingwinekZ 的 `datamine.json`。** 6 个 cmd 的官方语义。

对拍的键是 **cmd + 字段号 + XOR**，不是字段名。因为字段名两边混淆得不一样，按名字对不上。

## 第4节 不能按 cmd 号跨版本套名

这条要单独说，因为它是个很自然的错误。

`remielle-legacy 0.1.x-3.3.12`（CNBeta）和 OS 3.3.0 的 cmd 交集只有 **666 / 2578**。同一个消息名在不同版本里 cmd 号完全不同——`PlayerGetTokenScRsp` 在一边是 9435，另一边是 2452。

所以**语义可以跨版本照抄，cmd 号不行**。

## 第5节 公开的解密链参数

社区公开的解密链参数（OS 侧）：

```text
传输        UDP 20501 + KCP
初始 pad    MT19937-64(region_seed)，小端
会话 pad    MT19937-64(session_key)，大端
session_key = server_rand_key ⊕ client_rand_key
client_rand_key  用包时间秒数做 .NET Random 暴力
```

OS 各区服的 seed：

```text
Europe     9543521FC9C8CAED
America    50C21982AC009AF2
Asia       1A7E69FE2F49590A
TW,HK,MO   883B27204BF725D3
```

**没有 CN 的 seed。** 国服的这一环是靠自己逆出来的。

## 第6节 死胡同清单

这些仓库笔记里判定为无价值，记下来免得后人重走：

- `Hiro420/3.3.0_proto` 系列 —— 名字像 ZZZ，**内容其实是原神**的 proto。
- `4benjs/ZZZ-Dump`、`lilmayofuksu/ZZZRpcDumper`、`Asnxthaony`（旧版）—— 都是 CB（测试服）时代的。
- `qinfyy/NapDumper`、`RESource-RE/ZZZ-CB1-Dump`、`timing1337/ZenlessZoneZeroProtoDumper`、`MyDearMoon/ZenlessZoneZero-Dump` —— 同上。
- `WuP1ao0/zzz-332-private-server-notes`。
- `ccgenshin.com` —— 判为不可信：GitHub 链接全是 `#` 占位，下载指向 MediaFire 的 RAR。

## 第7节 外链清单

**私服 / 服务端仓库**

- Thaumiel（客户端补丁）：https://git.xeondev.com/CovenantOfDayat/thaumiel
- Remielle（服务端）：https://git.xeondev.com/CovenantOfDayat/remielle
- remielle-legacy：https://git.xeondev.com/remielle/remielle-legacy
- harp（verchiel 上游）：https://git.xeondev.com/cecilia/harp
- kafka（3.4.5 服务端）：https://github.com/thexeondev/kafka
- Yoshunko：https://github.com/yoshunko/yoshunko
- Yidhari-ZS：https://git.xeondev.com/yidhari-zs/Yidhari-ZS
- orphie-zs 文档：https://deepwiki.com/orphie-zs/orphie-zs
- ZZZKeys（RSA 密钥归档）：https://github.com/thexeondev/ZZZKeys

**工具**

- GracefulDumper：https://github.com/AleXu224/GracefulDumper
- zzz_packet_capture：https://github.com/AleXu224/zzz_packet_capture
- zzz_packet_capture_0delay（Rust）：https://github.com/pingwinekZ/zzz_packet_capture_0delay
- auto-discipher：https://github.com/hashblen/auto-discipher
- Iridium-ZZZ：https://github.com/hashblen/Iridium-ZZZ
- Il2CppDumper-ZZZ：https://github.com/Asnxthaony/Il2CppDumper-ZZZ
- fork：https://github.com/Toedcreature/ZZZ
- 米哈游启动器 API 文档：https://github.com/Furina1027/miHoYo-api

**数据 / 站点**

- ZenlessData（国服 build tag + 已解密数据）：https://git.mero.moe/Dimbreath/ZenlessData
- 客户端下载归档：https://github.com/A-Archives-and-Forks/ZZZ-Download-Library
- 官方公告：https://zzz.mihoyo.com/news/122904 、https://zzz.mihoyo.com/m/news/113526
- 3.4 测试服进度（NGA）：https://bbs.nga.cn/read.php?tid=47917967
- 3.4 正式上线：https://www.gamege.com/news/202611/301330.html
- 启动器 API：https://hyp-api.mihoyo.com/hyp/hyp-connect/api/getGameBranches?launcher_id=jGHBHlcOq1&game_ids[]=x6znKlJ0xK
- OS 启动器 API：https://sg-hyp-api.hoyoverse.com/hyp/hyp-connect/api/getGamePackages?game_ids[]=U5hbdsT9W7&launcher_id=VYTpXlbWo8
- CN CDN：https://autopatchcn.juequling.com
- 明确不可信：https://ccgenshin.com/

**社区**

- https://discord.xeondev.com/ 、https://discord.gg/reversedrooms 、https://t.me/reversedrooms

## 第8节 收获

**先查公开渠道，再动手。** 一开始以为协议要全靠逆，实际上 2578 个 cmd 的附着关系社区早就做完了，而且有两条独立管线交叉验证。查一圈公开资料，可能省掉一周。

**稀缺的东西和公开的东西不是一个维度。** cmd 号、字段号、xor key 是公开的；语义名、响应构造、官方抓包是稀缺的。知道哪些是公开的，才能把力气花在稀缺的那部分。

**对拍要用稳定的键。** 字段名两边混淆得不一样，按名字对不上；cmd + 字段号 + XOR 是稳定的。
