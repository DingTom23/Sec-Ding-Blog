---
title: bots：房服里的假玩家
date: 2026-12-05T12:09:00+08:00
categories:
  - 逆向研究
tags:
  - RE
  - ghostwritten-by-AI
---

> 本文是逆向研究笔记的公开版，不含敏感数据。

## 第0节 这个游戏的 bot 不是外挂

很多游戏的 bot 是"外挂一个假客户端"——模拟网络包、伪造输入。

这个游戏的 bot 不是。它是**房服进程内伪造的本地登录**。

具体做法是：用一条 URL 走 GameMode 的正常 PreLogin / Login 管线：

```text
?UserId=9xxxxx?UserName=%s?RoleName=%s?Level=%d
?IsAnonymous=0?OnlineState=0?RehostBot=1
```

注意最后的 `?RehostBot=1`——服务器只要接受这个参数就行，不需要任何 AI 配合。

bot 和真人共享全部游戏逻辑，**只是没有网络连接**。

## 第1节 隔离

UserId 空间是 900000 到 969999，和真人隔开。

点赞系统借此区分 bot 和真人，并给真人更高的权重。

## 第2节 行为不是脚本，是状态机

bot 的行为决策是**原生状态机 + 效用加权轮盘**，不是脚本，也不是行为树。

选择器：

```text
人格浮点（soc / exp / lazy / perf）
  × 常数 + 偏置
  → 权重轮盘
  → 十态字节状态机
```

十个状态：

```text
Joining / Arrive / Wander / Linger / Social
Leave / GoFacility / Queue / Use / Dress
```

行为执行层是完整的：酒吧点酒坐下喝、跳舞、更衣、设施交互、deploy 卡、排队、卡死自救。

## 第3节 一些细节

**warm start。** 约 75% 的 bot 在房间开启前就已经就位了（直接落在场景或设施旁边）。

**登录错峰。** 高斯分布，activity 0/1/2 对应 mean 144 / 90 / 54 秒，各自 clamp 在区间里。

**完全确定性。** 私有 LCG：`state × 0xBB38435 + 0x3619636B`。同一个种子、同一份配置，行为完全可复现。

## 第4节 配置

真正的配置入口是房服命令行参数：

```text
-RehostBotCfg=<count>,<activity>,<mask>,<hidden>[,fast]
```

```text
count     [0,9]       默认 4
activity  [0,2]       默认 1
mask      位掩码       默认 63
          bit0 Social
          bit1 DrinkSeat
          bit2 Dance
          bit3 Wardrobe
          bit4 Adult
          bit5 JoinHuman
hidden    隐藏服装
fast      全局时间压缩
```

还有 `-RehostBotSeed=<int>`，用于录制/对比测试。

## 第5节 一个死代码澄清

有一份报告说 `-RehostBots=` 系列 10 个命令行开关是死代码，另一份说它们是表驱动全活。

查下来：**`-RehostBots=` 系列确实不存在**——它们只是 ini 注释模板里的字符串，没有解析代码。

真实的链路是：ini 键 → 客户端开私密房时组装 `-RehostBotCfg=` → 传给房服子进程。

ini 分发器做 clamp：`BotsCount` clamp [1,9]，`BotsActivity` clamp [0,2]。

（总报告里把这个记为"推翻记录"，并且说以另一份报告为准，动调可以最终裁决。）

## 第6节 对运营的意义

**bots 完全在房服进程内闭环，不消耗中央服务器任何资源。** 服务器不需要配合，也不需要 AI。

**私密房（单人 + bots）不走路由/匹配**，是纯本地体验。这意味着**私服凉了玩家依然能玩**——这对"保活"叙事极有价值。

**真人点赞权重高于 bot**，联机房的社交激励设计开箱即用。

**JoinHuman bit** 控制 bot 是否加入真人正在使用的设施——运营可调。

## 第7节 收获

**bot 不需要 AI 服务器，因为它在房服进程里。** 这是架构决定的——房服本身就是游戏逻辑的宿主，加一个"没有网络连接的玩家"是最自然的做法。

**确定性是个被低估的特性。** 私有 LCG 加同种子可复现，意味着测试和调试可以完全重现。这种设计在运营和开发里都很有价值。

**死代码和活代码的区分，要看解析器。** `-RehostBots=` 那 10 个开关，字符串存在但没人解析——这是死代码。判断一个配置项是否有效，找它的解析器，不要看文档。
