---
title: ASCACHE：24MB 字节码全解
date: 2026-12-05T12:07:00+08:00
categories:
  - 逆向研究
tags:
  - RE
  - ghostwritten-by-AI
---

> 本文是逆向研究笔记的公开版，具体 opcode 编号已隐去，只保留结构、数字和方法论。

## 第0节 游戏逻辑藏在哪

这个游戏是 UE5 + **Angelscript**。

Angelscript 是一个嵌入式的脚本引擎，UE 有个分支叫 `UnrealEngine-Angelscript`，把脚本编译成字节码再预编译进缓存。游戏逻辑不在 C++ 里，也不在蓝图里，在脚本里。

缓存文件是 `PrecompiledScript_Shipping.Cache`，24.6MB，装在一个叫 ASCACHE1 的容器里。

**把它解开，等于拿到全部游戏逻辑。**

## 第1节 装载链

先把装载流程搞清楚：

```text
1. 依次探测 PrecompiledScript_Shipping.Cache
   → 没有且带 -as-accept-shipping-cache 再探
   → 否则 PrecompiledScript.Cache（开发态）
2. 加载后做 128-bit transpile hash 对比
   （缓存头 hash XOR 二进制内嵌指纹）
   不匹配 → "Transpiled code will not be used" 并丢弃预编译数据
3. RehostModules: %d angelscript modules active, %d modules in precompiled data
4. -as-development-mode 开启热重载（*.as 源码监视）
```

关键在第二步：**缓存和构建绑定**。缓存头里有一个 transpile hash，和二进制里内嵌的指纹异或比对。不匹配就丢弃。

## 第2节 签名是个摆设

`.sig` 文件只有 572 字节。

查下来：**游戏里没有强制校验路径。**

`-as-rehost-verify` 只是一个开发工具——导出函数签名比对，verify-only 模式直接退出。日常游玩路径不验证。

更关键的是：**transpile hash 存在缓存自己的头里，不是独立签名。**

这意味着：**原位编辑字节码，只要不改 header，就能携带修改后的脚本逻辑。**

脚本 mod 的密码学障碍是零。

## 第3节 容器布局

ASCACHE1 的结构：

```text
16 B   transpile hash
版本   4
模块表 1353 个
7 个全局段：
  类型        4065
  类型 ID
  函数        23157
  函数 ID
  静态类型    38545
  名字        4246
  名字 hash   20167
```

总序列化器加 8 个段序列化器簇。

这里有个很重要的发现：**这些序列化器是读写双向复用的。** 生成缓存的参数走的是同一套代码。

也就是说：**不仅能读，还能写。** 这是脚本 mod 能成立的技术基础。

## 第4节 opcode 表是魔改的

天使脚本公开的 opcode 表在这里**不能用**。

从二进制恢复出来的 256 项 opcode 表，和公开版本比：

- `CALLSYS` 用 64 位函数指针（公开版不是）。
- `ALLOC` 是 QW + DW 两个操作数。
- 新增了 `JLowZ`、`JLowNZ`、`Thiscall1`、`FinConstruct`、`TrackRef`、`PshV1`、`PshVMemObj` 等 187 到 219 号的指令。

**用公开 AngelScript 的表去解，会解错。**

## 第5节 第一次解码：4,561 个函数

第一版反汇编器跑出来的结果：

```text
4,561 / 4,561 个函数精确解码
未知 opcode 0
8,333 / 8,333 个跳转全部落在指令边界
CALLSYS 16,633 / 16,633 个目标全部解析出名字
逐字节解析到 EOF，分毫不差
```

这个结果看着非常完美——零未知、零越界、精确到 EOF。

## 第6节 然后发现漏了一大半

做 GM 执行器分析的时候，发现一个函数的**嵌套记录**没被解出来。

ASCACHE 的每个模块第一条记录是 328 字节的类描述符，里面有方法、构造函数、析构函数三个嵌套结构。第一版反汇编器只解了顶层。

补解工具跑完，产出：

```text
71 MB
30,358 个带字节码的函数
```

**从 4,561 到 30,358，差了六倍多。**

"逐字节解析到 EOF 分毫不差"这个结果，看着完美，其实是把嵌套记录当成了普通数据跳过去了。

## 第7节 修正的影响

补完之后要复核之前的结论。已经复核的：

- bot 相关：仍然零命中（不变）。
- invite / password：仍然零命中（不变）。
- **GM 面板：被推翻**——方法全在嵌套记录里。

所以之前基于第一版产物的"某模块没有方法字节码 / 某名字零调用"类结论，都要用补全版重新过一遍。

## 第8节 读出来的东西

脚本层解开之后，很多东西直接可读。

比如角色解锁：

```text
RoleIsUnlocked(Role) = BattlePassSystemProxy.IsPremium(GetRoleBPID(Role))
```

也就是说，**角色解锁是战令付费门**。这和客户端全解锁模式是两套独立的门（还有第三道挂机解锁）。

比如亲密度解锁表：

```text
Nail        lv1
Tattoo      lv7
PubicHair   lv4
BallGag     lv4
Touch       lv3
WombTattoo  lv5
WeddingDress lv6
HairColor   lv1
BreastSize  lv4
判定：RoleFavorFunctionIsUnlocked = FavorLv >= 所需等级
IsCrush = FavorLv >= 5
```

比如服装防作弊：

```text
SanitizeWornClothesByOwnership
  把玩家身上未拥有的服装置空，并且上传
```

## 第9节 收获

**"零未知、精确到 EOF"不等于解全了。** 第一版解码的四个零（零未知 opcode、零越界跳转、零失败、零误差），看起来完美，但它漏掉了六分之五的函数。**完整性不是靠"解析器没报错"证明的，是靠"和另一个独立来源对账"证明的。**

**嵌套结构是最容易漏的地方。** 328 字节的类描述符里藏着三组嵌套记录，第一版把它们当成了普通数据。这类结构在反序列化格式里很常见。

**读写复用是个好设计，也是好线索。** 序列化器读写双向复用，意味着"能读就能写"——这是脚本 mod 能成立的技术前提，也是判断"这个格式能不能改"的一个信号。
