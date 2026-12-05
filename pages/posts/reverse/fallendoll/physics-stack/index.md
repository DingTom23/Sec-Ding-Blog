---
title: 自研物理栈：脂肪是真的，布料是空的
date: 2026-12-05T12:06:00+08:00
categories:
  - 逆向研究
tags:
  - RE
  - ghostwritten-by-AI
---

> 本文是逆向研究笔记的公开版，不含敏感数据。

## 第0节 改造版最大的技术资产

把 cvar 表拉出来看，改造版自己造了一整套物理系统，不依赖引擎原厂实现：

```text
ph.Fat.*     110+ cvar   脂肪物理主系统
ph.FatL.*     65+ cvar   分层脂肪（Layered）
ph.Cloth.*    40+ cvar   布料
```

规模堪比 I 社那类游戏。这是改造版最值钱的东西——比授权绕过值钱得多。

## 第1节 脂肪物理是真的

`ph.Fat.*` 那一百多个 cvar，从名字就能看出系统的复杂度：

**下垂（sag）**：`CustomSagDrop`、`LiftMult`、`AntiGrav`、`PerkyGrav`。

**摆动（swing）**：Min / Max。

**whip**、**UV-kick 顶点波**。

**MeshPressure**：网格压力凸出、空腔保持、环宽。

**StepJolt**：脚步震动涟漪，8 个参数。

**MoveRipple**、**Skin**：表皮惯性、频率、阻尼 6 个参数。

**Flow**：流动 DC / Tau / Recover。

**ShapeMatch**、**DeepPin**、**Wind**、**AutoImpulse**（自动冲量波，12 个参数）、**LOD 分级**。

`ph.FatL.*` 那 65 个是"分层脂肪"的专项，其中最有意思的是 **PD 穿深响应 whip**：

```text
PDCapsuleMaxPushCm / PDCapsuleDepthFade / PDWhipGainScale
PDWhipInterp / PDInwardMaxCm / PDRealFrameDt / PDRestFrameDamp
```

看名字就明白了——这是交合时的脂肪形变物理响应。

**这套东西是真的在跑。** 对照证据：`FRigUnit_FatLayered` 的核心函数是 46KB 的真实代码。

## 第2节 布料是空的

`ph.Cloth.*` 那 40 多个 cvar 看起来也很像回事：`BendStiffness`、`StructStiffness`、`Tether`、`Sweep*`、`Backstop`、`Iterations`……

但挖下去发现：**求解器本体是个空壳。**

`FRigUnit_ClothSolver::Execute`（62 个参数）调用的核心，是 **3 个字节的 `retn 0`**。

一个空函数。

链接器的 ICF（Identical COMDAT Folding）把空函数折叠了，说明它从来就是个空实现。对照一下：生产用的脂肪 `FRigUnit_FatLayered` 核心是 46KB 真实函数，同一个家族的 `FRigUnit_BreastSoftBody` 也共用那个空核心。

**这是未完成的 R&D。**

## 第3节 三条独立证据

光看一个空函数还不够，得证明它真的没在用。

**证据一：34 个 ph.Cloth cvar 里，30 个物理量零读者。** `BendStiffness`、`StructStiffness`、`Tether`、`Sweep*`、`Backstop`、`Iterations` 这些，全都没有读取代码。

**证据二：Attach 命令只建组件。** 它写 config、cage、常量，但**不建图、不求解、不发布**。Status 里显示的 `points=0 / installed=0` 是格式串字面量，不是真实数据。

**证据三：全 pak 67,673 个 uasset 零引用。** 没有资产引用这个 RigUnit、组件或配置；启动自检不检查它；默认 `Enable=0`、`AutoAttach=0`、没有 registry。

结论：**原工程大概率从来没把它接线到发布内容，玩家从未见过它运行。**

## 第4节 那实际的布料是哪来的

三套厂商/原工程机制：

**ChaosCloth。** 2,283 个套装 mesh 里有 221 个（9.7%）内嵌 `ClothingAssetCommon + ChaosClothConfig`。`KeepCloth=1` 保护这 221 件不被 wrap 图覆盖——这已经是当前设置。

**KawaiiPhysics 骨链。** 84 个资产、48 个套装目录。改造版还给它加了 `LogBones` / `SkipRoot` 调试 cvar。

**ClothWrap。** 把身体的 fat / UVWave 形变迁移到衣服上。注意它是**迁移**，不是动力学——衣服跟着身体形变走，但没有自己的布料模拟。

## 第5节 补救路线

如果想让布料真的动起来，四条路：

**a) 零补丁。** 保持 `KeepCloth=1` 加现状。这是正确姿势——原求解器默认就是关的，补它也不改变观感。

**b) 给缺布料的衣服补 Chaos 数据。** 没有工程的话，2 到 6 周做工具链，每件衣服 1 到 3 天。

**c) 从零自写求解器。** 4 到 8 人周做 MVP。schema、输出数组、cage 发布目标都能静态还原，但发布 API 和驱动接线是主要风险。

**d) 死代码接回。** 在这份二进制上不成立——唯一副本就是那个空壳。除非能找到非 rehost 的原版 exe 作算法参考。

## 第6节 一个附带发现：录制回放链

`-RehostFat*` 那 20 个命令行开关里，有一整套录制回放：

```text
Rec / Replay / ReplayCarry / ReplayDamp / ReplayGrid
ReplayMidpoint / ReplayOv / ReplayStiff / ReplaySwing / ReplayTag
```

这是物理调参工具链的残留。可以用来对比穿模、录制复现——对调试布料问题很有价值。

## 第7节 收获

**cvar 多不等于功能在。** 40 多个布料 cvar，30 个零读者，核心是空函数。判断一个系统是否"活着"，要看有没有真实消费者，不看参数面有多大。

**空壳和未完成是两回事。** 这个空壳是"从来没接线"，不是"接线断了"。前者说明开发做到一半放弃了，后者说明发布时漏了。两者的补救路线完全不同。

**对照是判断"真假"的最好办法。** 脂肪的核心 46KB、布料的核心 3 字节，放在一起看，一眼就知道哪个是真的。
