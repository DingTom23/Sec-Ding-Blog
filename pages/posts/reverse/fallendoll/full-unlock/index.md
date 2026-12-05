---
title: 全解锁就是 profile.ini 里的一行字
date: 2026-12-05T12:11:00+08:00
categories:
  - 逆向研究
tags:
  - RE
  - ghostwritten-by-AI
---

> 本文是逆向研究笔记的公开版，不含敏感数据。

## 第0节 我以为是改数据

一开始的思路很自然：全解锁嘛，肯定是要么改存档数据，要么服务器发一个"已解锁"的标记。

查下来发现完全不是。

**解锁状态就是每个存档 `profile.ini` 里的一行：**

```ini
Mode=FullUnlock
```

有这一行就是全解锁；没有这一行就是原版进度。就这么简单。

## 第1节 它是怎么工作的

模式字节在某个全局变量里（1 表示 Original），访问器函数全二进制有 33+ 个调用点。

**没有任何逐物品的解锁位。** 原版官服的 `unlockFunctions` 字符串零 xref——是死代码遗物。

那"全解锁"到底改了什么？

**不是改数据，是改取值路径。**

三个关键点：

**背包填充器**：两种模式枚举同一份全物品 DT 目录。

**分流器**：`cmp al, 1; je 原版`。原版走进度账本过滤的副本，全解锁直接查全目录。

**数量存取器**：原版有 99999、1200、周点赞上限这些封顶（键在 DT_Global），全解锁没有。

所以"全解锁"不是"给你一堆物品"，而是"读物品目录的时候不按账本过滤"。

## 第2节 从零开始是内置功能

这是另一个反直觉的发现。

新账号的播种函数**没有任何模式分支**——两种模式播种完全相同的零进度数据（默认外观物品、研究通行证、建号天数）。

也就是说：**从零开始不需要任何补丁。**

游戏标题界面右下角有个服务器按钮，点开是存档列表：

```text
新建 "New: original progress"
切换
重置（自动备份）
删除
恢复（每档留 10 份备份）
```

**这是内置功能。** 多档并存互不污染。

而且原版档还带一个内置的存档编辑器（Settings > Game > Resources and unlocks）——本质上是官方作弊器。

## 第3节 服务器推送零进度

如果想让服务器控制进度，协议原生支持：

服务器把账号数据换成空账本，**epoch + 1**，客户端就会触发 `server copy replaces the local data` 强制覆盖。

真机已经观测到 epoch 回滚生效。客户端零改动。

## 第4节 脚本层的两道门

`Mode=FullUnlock` 之外，脚本层还有两道独立的门：

**角色解锁：**

```text
RoleIsUnlocked(Role) = BattlePassSystemProxy.IsPremium(GetRoleBPID(Role))
```

战令付费门。

**挂机解锁：**

```text
A_PlayerData.HangUpUnlock >= 3
```

所以完整的是三道门：客户端模式、战令 premium、挂机解锁。

不过有个整合验证值得记：模式访问器的 33 个直接调用点**全部在 LocalBackend / 进度簇**，没有一个在战令代理代码区。

也就是说，**战令 premium 判定不直接读解锁模式**。全解锁档下角色全可用，更可能是因为战令数据本身被本地 mock 填满了，或者那个判定在全解锁流程里根本没被调用。

（这一条建议动调确认：全解锁档和原版档各断一次 IsPremium 相关调用，对比返回值。）

## 第5节 进度循环还活着

一个容易忽略的点：**全解锁只改可见性、所有权、数量的取值路径，不跳过累积逻辑。**

真机日志实证：

```text
TouchRole favour role=Juzi +1 (asked 1, daily capped)
lv 6 exp 2100 -> 2100 today 1/30 overflow 1
```

XP 初始化、好感度日上限、溢出，全都在照常结算写 `Favor.txt`。

商店、任务、战令、签到、邮件这些原版循环在 LocalBackend 里全实现了。

所以从零开始不需要"恢复"任何逻辑——它们本来就在。

## 第6节 存档结构

```text
Saved/RehostLocal/
  Current.txt                 下次启动进入的存档 id
  Profiles/<id>/
    profile.ini               Name= / Mode=FullUnlock / Created= / Owner=
    Progression.txt           进度账本（Unread / PackG / TotalG / ShopWeek /
                              Shop / BPDefault / BPWeek / TaskDay / Task /
                              Research / SignIn / Dance / Mail* / Stamina）
    Favor.txt                 Day / Overflow
    Wardrobe.txt              衣橱（Worn / Colors / Appearance / Preset / RoleState）
  Sync/<id>/sync.json         {"account","name","rev","epoch"} + base/ 三路合并副本
  Backups/<id>/<时间>-<原因>/  重置/删除/恢复前自动备份，每档留 10 份
```

账号同步的语义：

```text
三路合并，server-wins 逐键（%s: changed on both sides, the server's kept）
epoch 回滚强制覆盖
顶号 kicked / another_login
服务器删号 → 本地 detached
上传单位是文件集（Profiles/<id>/ 下 *.txt 逐文件）
```

## 第7节 收获

**"解锁"的实现方式比"解锁"本身更有信息量。** 不是改数据，是改取值路径——这个设计意味着解锁状态不占存储、不可枚举、也没法通过"改某个物品的 flag"来实现。理解这一点，才能理解为什么一行 ini 就能全解锁。

**"从零开始"是内置功能。** 这个发现直接省掉了一整个开发方向——不用做补丁、不用做服务器推送，游戏自己就有。

**模式分支的调用点分布是证据。** 33 个调用点全在进度簇、不在战令区——这个分布本身就是"战令判定不读模式"的证据。有时候，一个"没有"比一个"有"更能说明问题。
