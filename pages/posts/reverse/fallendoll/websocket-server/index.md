---
title: WebSocket 游戏服：26 个消息就够
date: 2026-12-05T12:08:00+08:00
categories:
  - 逆向研究
tags:
  - RE
  - ghostwritten-by-AI
---

> 本文是逆向研究笔记的公开版，具体消息名和字段已隐去，只保留结构和方法论。

## 第0节 一个好消息和一个坏消息

游戏服入口是一个 WebSocket 路径——但实际不是 wss，是 **HTTPS 升级**。

好消息：全解锁档**从来不连它**。

坏消息：原版进度档要连。

## 第1节 全解锁档绕过整条路

门是一个函数，它要求 `IsOriginalProgress() == 1`。

也就是说：**全解锁模式的档，整条 WS/op 路径根本不启动。**

真正连 WS 的是"原版进度档"加配置文件里的 `GameServer=remote`。

触发链是四道门 AND：

```text
维护检查 → 账号对话框 → license/lease → 账号 REST 同步 → WS 登录
```

NetMode、匿名、账号类型都不参与。

所以对于单机/小圈子私服，"不连 WS"是完全合法的运行方式——这是路线 A 的基础。

## 第2节 传输层

WS 的底层是 **WinHTTP**（动态解析 `winhttp.dll`）。libcurl 那套 WS 属于别的子系统。

基址必须是 `https://host:port`，WebSocket 靠 `WINHTTP_OPTION_UPGRADE_TO_WEB_SOCKET` 在 HTTPS 上升级。**没有 ws/wss 开关。**

证书 pin 和 HTTP 面共用同一套：不信系统 CA（`SECURITY_FLAGS=0x3300`），对证书 DER 做 SHA-256 小写 hex，和配置里的 `Fingerprint` 比对，发送前和响应后各一次。

所以私服必须改 `Server` 和 `Fingerprint`——默认内置的是作者的服务器。

## 第3节 帧格式

```text
u32 msg_id (LE)
u32 seq    (LE)
标准 protobuf body
```

没有长度字段——靠 WS 的消息边界。单条不超过 8 MiB。

`msg_id = crc32(ASCII 消息名) & 0x7FFFFFFF`，205 个消息全部校验通过。

Upgrade 请求头：UA `FallenDollRehost-Game/1`、`Authorization: Bearer`、可选的会话/租约头，没有子协议。

## 第4节 schema 不是 proto 文件

205 个消息的 schema 不在 `.proto` 里，是**原生静态注册表**。

每条 0x20 步长：

```text
{ name, crc32, fields, count }
字段 { number, name, kind, type, type2, type_ptr }
```

205 条 × 632 字段。类型枚举 1 到 17 是标准映射，map 也是标准，数值 repeated 建议逐元素 tag。

全量还原成了 `.proto` 风格。

## 第5节 登录序列

```text
VerifyLoginTokenReq/Rsp        status = 1
PlayerLoginReq/Rsp             status：1 继续 / 11 种子交换后重发一次
                                        / 5 顶号 / 0xCD 无角色数据
PlayerMainDataReq（空）+ 服务器先推账本再回 PlayerMainDataRsp{status=1}
心跳 = 应用层 PingReq/Rsp，约 15 秒，回显 client_time_ms
```

## 第6节 一个很妙的逃生门

对 Upgrade 请求回 **404**，客户端会**安静降级**：不重试、不报错、UI 也不变灰。

客户端侧的等价物是 `GameServer=local`。

依赖矩阵一共 18 项：XP、好感、任务、签到、战令、商店、合成、开包、换装、AFK、成就、点赞，**全部本地实现并写盘**。WS 不通不报错、不变灰。

WS 只负责四件事：服务器账本副本、op 校验、顶号、跨设备同步。

活跃的 WS 消息集只有约 26 个，其余约 180 条是原版 schema 的遗留。

## 第7节 两条实现路线

**路线 A（推荐，最省事）：** 账号 REST（或者关掉账号同步）加游戏服路径回 404 → 客户端安静降级，全部功能本地可用。

**单机/小圈子私服到此为止即可。**

**路线 B（真做 WS）的最小集：**

```text
TLS + 证书 pin → 101
→ VerifyLoginTokenRsp{1}
→ PlayerLoginRsp{1 或 11→账本 ACK{1}→重发→1}
→ 先推账本
→ PlayerMainDataRsp{1}
→ Ping 回显
→ OpAck{client_seq, status:1}
```

顶号、op 校验、合并、重连队列全部可以省略——不做就不触发。

## 第8节 RehostOp

客户端上报操作的通道：

```text
{op, now, tz, role, map, hash, client_seq}
Ack {status, client_seq, match, rev, text, favor, rng}
```

op 名有 30 多个：商店购买、签到、领任务、战令、邮件、读物品、合成、跳舞等等。

重连结构是 `{seed, client_seq, server_seq}`，未答的 op 重发，≥5 个未答就放弃转离线。

## 第9节 收获

**"客户端能不能不连服务器"是最该先问的问题。** 这个游戏的依赖矩阵是 18 项本地实现，WS 只是账本副本。搞清楚这一点，路线 A 就直接省掉了整个 WebSocket 实现。

**404 降级是个好设计。** 对升级请求回 404，客户端安静降级，不重试不变灰。这种"优雅降级"在写私服时是最好的朋友——它让你可以先不做，以后再做。

**schema 在注册表里，不在 proto 文件里。** 205 条 × 632 字段的静态注册表，全量还原成 proto。这种"schema 是数据不是文件"的设计，在 UE 游戏里很常见。
