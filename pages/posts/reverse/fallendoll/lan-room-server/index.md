---
title: LAN 房间服：三条通道和一个明文发现协议
date: 2026-12-05T12:10:00+08:00
categories:
  - 逆向研究
tags:
  - RE
  - ghostwritten-by-AI
---

> 本文是逆向研究笔记的公开版，不含敏感数据。

## 第0节 联机架构长什么样

这个游戏的联机分三个通道，职责完全分开：

```text
UDP 7777    引擎原生 UE replication（全部 gameplay）
UDP 7787    自研协议 FDREHOSTLAN（发现 + 加入前体检）
TCP 17777   原版在线会话总线（LAN 流程被 LocalBackend mock 旁路）
```

**没有 TCP gameplay。** 所有游戏内的同步都走 7777 的 UE replication。

## 第1节 房间服子进程

主机玩家进图（`NetMode=Host`）之后：

```text
StartRoomMatch
  → spawn 房间服子进程（同 exe，-nullrhi -nosound -unattended）
  → 子进程 listen 建房 + 写 ready 文件
  → 主进程 FTicker 0.5 秒轮询 ready
  → ClientTravel 自连 127.0.0.1:7777
  → 子进程上线 FDREHOSTLAN responder (UDP 7787) 对外广播
```

生命周期有几点值得记：

**派生器在某个函数里。** roomSpec / lanSpec 相同就复用旧进程，不同就先杀再派。

**子进程会被强制 Null OSS。** 派生前写 `Engine.ini`：`[OnlineSubsystemSteam] bEnabled=False`、`DefaultPlatformService=Null`。LAN 只有 UDP 直连一条路。

**看门狗是纯 FTicker 0.5 秒轮询。** 查 quit 文件加 `OpenProcess` 父 PID，没有独立 watchdog 线程。主进程写 quit 文件优雅关房，超时强杀。房主崩溃 → 子进程自杀，**没有房间转移、没有重启**。

## 第2节 gameplay 协议几乎没改

`URehostIpNetDriver` 是 `UIpNetDriver` 的**薄子类**。

vtable 绝大多数槽指向引擎原版，只覆写了一个槽（142）：复制可见性过滤器，让占位 pawn 在 avatar 生成前只对 owner 可见。

**mod 对复制系统的改动极小，其余全是引擎原生 replication。**

## 第3节 FDREHOSTLAN：明文发现协议

这是唯一自研的协议，格式很简单。

**query**（浏览器 → 7787，1 秒一轮）：

```text
FDREHOSTLAN?1 <nonce>
```

中间那个 `1` 是占位常量，应答方不校验。

**reply**（单播回源）：

```text
FDREHOSTLAN!{"guid","name","map","ver","port","players","max","nonce"}
```

JSON，nonce 回显。

广播目标：`255.255.255.255`、各网卡的定向广播、`127.0.0.1`（同机双开），加历史地址。

超时：probe 10 秒；主机 3.5 秒没有 reply 就认为消失。

## 第4节 版本协商

`-RehostLanVersion=` 的默认值是：

```text
1-<exe PE 头 TimeDateStamp 的 8 位 hex>
```

**每个 build 自动不同版本，不同编译默认互不联机。**

广播和 join 双向全等比较。join 的二次校验在 `InitNewPlayer`，从 travel URL 的 `?RehostVer=` 取值，不等就拒绝（`REHOST_VERSION`）。空值宽容跳过。

不同 build 想互联，两边同时 `-RehostLanVersion=<相同串>` 就行——**零补丁**。

## 第5节 入房门禁：只有三道

`InitNewPlayer` 只检查三件事：

```text
版本串相等
满员（REHOST_ROOM_FULL，bot 有挤占豁免）
重复 player id
```

**没有任何凭证、票据、白名单校验。** LoginToken 被收进初始化数据，但原生不验证。

脚本层也查过：ASCACHE 全库检索 `invite` / `password` / `whitelist` / `roomcode`，零命中（用补全嵌套记录的 30,358 个函数复核，仍零命中）。

所以：**任何人能直连 UDP 7777 加入房间。** 对私服运营来说，不用实现票据系统；但也意味着房间服没有访问控制，要加门禁得在 7777 前面放代理，或者补丁 `InitNewPlayer`。

## 第6节 `-RehostLanPrivate`：单机加 bot

这个 flag 不创建 responder，spawn 时强制子进程 `-multihome=127.0.0.1`。

发现 socket 和游戏监听全绑回环——LAN 上既看不见也连不进。这就是"单机 + bot"模式。

## 第7节 真机验证

2026-12-04 用 x64dbg 实测，全部确认。

**Single + Bots=0 不派生子进程。** 日志走 `[LocalBackend] StartRoomMatch ... -> local OpenLevel`，直接本地开图。这解释了"单人没有房间服"。

**Bots=1 会派生子进程。** 实测子进程命令行：

```text
-RehostRoomServer=Room_Club -port=7777
-RehostReadyFile=".../RoomServer.ready"
-nullrhi -nosound -unattended -NoSplash -nosteam -NotInstalled
-DisablePlugins=CacheSignatureVerifier -TestSteamCode=REHOSTLOCAL
-UserDir=".../RehostRoomServer/"
-abslog=".../RehostRoomServer.log"
-RehostParentPid=<主PID>
-RehostQuitFile=".../RoomServer.quit"
-RehostLanName="<计算机名>"
-multihome=127.0.0.1
-RehostShowHidden
-RehostBotCfg=4,1,63,0
-RehostLanPrivate
```

子进程绑定 `UDP 127.0.0.1:7777`，写 ready，日志显示 4 bots 活动、5 players in room、1 humans。

**17777 全程无连接。** netstat 观察，子进程只绑 UDP 7777，没有任何 TCP 17777 连接。

这一条很重要：**私服不需要 mock 17777。** 之前一直担心"子进程会不会去连本地 TCP mock 登录卡住"，实测证明不会。

## 第8节 运营视角的可用接口

**入房零凭证** → 不用实现票据系统，但也没有访问控制。

**FDREHOSTLAN 明文简单** → 可以写一个独立的房间目录服务器：伪造 responder 应答，把公网房间注入客户端浏览列表（reply 是单播 JSON，nonce 回显就行）。或者做 LAN 中继、跨网段桥接。**多机联机零补丁即可用。**

**版本钥匙可统一** → 私服统一分发同一 build 即天然互通；混装客户端用 `-RehostLanVersion=` 对齐。

**profile 15 秒超时** → 服务器应答窗口。`player %d sent no profile in 15 s -> login with defaults`，后端慢于此就丢档。

## 第9节 收获

**三条通道职责分离得很干净。** 发现用 UDP 7787、gameplay 用 UDP 7777、在线会话用 TCP 17777。搞清楚这个分工，联机架构就清楚了。

**"入房零凭证"是最值得先确认的事。** 它决定了私服要不要实现票据系统——答案是不用。

**真机验证能省掉一整类担心。** 17777 那个疑虑，静态上一直没定论，x64dbg 跑一次 netstat 就解决了。有些问题，静态永远不确定，动一下五分钟。
