---
title: 类型数组和泛型：16 字节里装着所有签名
date: 2026-12-05T10:05:00+08:00
categories:
  - 逆向研究
tags:
  - RE
  - ghostwritten-by-AI
---

> 本文是逆向研究笔记的公开版，具体地址已隐去，只保留结构描述和方法论。

## 第0节 终点站

前面讲的几张表——类型表、方法表、字段表、参数表——它们都有一个共同点：字段里存的不是类型本身，而是一个下标。这个下标指向哪里？

指向一张叫 **typeArray** 的表。它是所有签名的终点站：字段类型、参数类型、返回类型、接口、泛型实参，最后全都落成 typeArray 的一个下标。

所以这张表必须解开。不解它，你手里就只是一堆"类型 444050"、"类型 308"这样的数字。

## 第1节 一条 16 字节的条目

typeArray 有个和前面那些表不一样的地方：**它不在任何一个 metadata blob 里，它在 exe 里面**。

条数从哪来？从 registration 描述符里一个字段减一个常数解出来，是 690,935。这又是一个"独立计数源"——exe 侧的运行时结构自己说的，和 metadata 那边的任何东西无关。

一条 16 字节长这样：

```text
+0x0  qword  data    —— 含义跟着 kind 变
+0x8  u16    attrs   —— bit 0x1000 = HasDefault
+0xA  u8     kind    —— 类型类别，有效范围 0x01..0x1E
+0xB  u8     byref   —— bit 0x40 置位 = 引用传参
```

这里有个设计我觉得挺妙的：**byval 和 byref 不由两条条目表达，就差一个位**。同一个 `int` 既是 `int` 也是 `int&`，靠 `+0xB` 的 0x40 位区分。所以渲染签名的时候要多看一个字节，不然 `TryGetValue(TKey key, TValue& value)` 里的那个 `&` 就丢了。

尾部还有 9 条是填充，kind 是 0 或者一个超出有效范围的值，不属于有效条目。

## 第2节 kind：别拿 stock 文档套

kind 是这张表的灵魂，它决定 data 字段怎么解释。

基础类型族是 `0x02` 到 `0x0E`，依次是 bool、char、sbyte、byte、i2、u2、i4、u4、i8、u8、r4、r8、string。这一族的 data 没有意义，因为类型已经由 kind 说完了。

复杂一点的：

| kind | 语义 | data 里是什么 |
| :---: | :--- | :--- |
| 0x11 | 值类型 | 低 24 位是 typeDef 下标 |
| 0x12 | 类 | 低 24 位是 typeDef 下标 |
| 0x13 | VAR，类型级泛型参数 | 泛型参数序号 |
| 0x15 | GENERICINST，泛型实例 | 实例索引 i |
| 0x18 | IntPtr | — |
| 0x1C | 本 build 的"直接继承 System.Object"标记 | Object 自己的下标 |
| 0x1D | 单维数组 | **一个 VA**，指向元素类型的条目 |
| 0x1E | MVAR，方法级泛型参数 | 同 VAR |

这里有个必须强调的坑：**`0x1C` 和 `0x1D` 在 stock IL2CPP 的文档里字面对应 OBJECT 和 SZARRAY，但在这个 build 里语义不一样**。`0x1C` 被实证是"继承关系的标记"——父类型是 Object 的时候，父条目就是一条 `0x1C`。它不是"这是个 object 类型"，而是"它的父是 object"。

所以别拿 stock 的枚举名去套。**以本 build 的锚点为准**。这句话在这个项目里说过好几遍，因为"公开资料说 X"是最容易让人掉坑的。

几个实读的字节可以当锚点用：

```text
m_CachedPtr   kind=0x18  → IntPtr
m_GameObject  kind=0x12  → UnityEngine.GameObject
sizeDelta     kind=0x11  → UnityEngine.Vector2
Object 引用   kind=0x1C
```

返回类型那边也有几个固定槽位挺好用：`void`、`bool`、`string`、`int` 各有一个固定的下标。解方法表的时候，如果某个方法的 returnType 解出来是那个 void 槽位，你就知道它是 void——这比去查表快。

## 第3节 三环验证

一个字段的类型对不对，要走完三环才算数。

拿 `m_CachedPtr` 这个字段举例：

第一环，字段表。字段表每条 8 字节，`+4` 那一列解出来应该是一个 typeArray 下标，解出来是 444050。

第二环，typeArray。读第 444050 条，kind 应该是 `0x18`，也就是 IntPtr。

第三环，如果 kind 是 `0x11` 或 `0x12`（值类型或类），还要拿 data 的低 24 位当 typeDef 下标，去类型表里把类型名解出来。比如 `m_GameObject` 那条，data 低 24 位去类型表里查出来得是 `UnityEngine.GameObject`。

三环都通了，才算闭环。中间任何一环不对，定位都很清楚：字段表那环不对是 fmask 的问题，typeArray 那环不对是文件偏移算错了，类型名那环不对是类型表的掩码问题。

`m_CachedPtr` 必须解到 kind `0x18`——这是全表里最便宜的一个判据，因为 `UnityEngine.Object` 只有两个字段，另一个是 `OffsetOfInstanceIDInCPlusPlusObject`。

## 第4节 泛型实例化：横跨两个 blob 和 exe 的三级链

现在说泛型。il2cpp 把每一个实例化泛型（`IList<int>`、`Dictionary<int,string>` 之类）表示成 typeArray 里一条 kind `0x15` 的条目。这条条目的 data 不是类型，是一个**实例索引 i**。

拿到 i 之后，要走三级才能看到实参：

```text
typeArray 条目 kind 0x15, data = i
  → T1[i]     @ startup blob        = {A u32, typeDef u32}   （411,433 条）
  → block[A]  @ exe                 = {argc u32, pad u32, argvPtr qword}（69,716 块）
  → argv[j]   qword = 一个 Il2CppType* 指针
  → 实参下标  = (argv − 基址 − typeArray 偏移) / 16
```

喜欢这条链的原因是它的空间跨度：起点在 exe 里的 typeArray，第一跳到 startup blob，第二跳回到 exe，第三跳的 argv 也在 exe 里。也就是说**同一个类型的三份数据分散在三个地方**，而且互相咬合。任何一环的偏移算错，链条就断了——所以它天然是个验证器。

实跑一个看看。某个实例的 A 是 0，typeDef 指向 `IList`1`；`block[0]` 的 argc 是 1，argvPtr 指向 exe 里的一条；`argv[0]` 读出来减掉基址再除以 16，得到下标 1；`types[1]` 的 kind 是 `0x1C`，也就是 object。

所以这个实例是 ``IList`1<object>``。和锚点逐字对上。

## 第5节 为什么 block 比 T1 少这么多

三级链里有个数字很显眼：T1 有 411,433 条，block 只有 69,716 块。差了六倍。

原因是**实参相同的实例共用一个 block**。`InternalEnumerator`1`、`IEnumerator`1`、`IList`1` 的 A 都是 0——它们的实参都是 `object`，所以指向同一个 block。

反过来 `IComparer`1` 的 A 是 9，指向 `block[9]`，实参是 types[95]，kind `0x12`，是个类。

这其实是 il2cpp 自己的一种去重：泛型实例的"形状"只有这么多种，四十多万个实例共享不到七万种形状。理解这一点之后，就不会把"block 数比 T1 少"当成哪里错了。

## 第6节 嵌套泛型和 VAR

泛型是可以套泛型的。`Dictionary`2` 的接口表里有 ``ICollection`1<KeyValuePair`2<TKey, TValue>>`` 这种东西——外层是泛型实例，实参本身又是泛型实例。

处理方式很朴素：递归。argv 指到的那个下标如果还是 kind `0x15`，就再走一遍三级链。`dump.py` 里递归深度限制为 8，防止出现环。

这里有个有意思的地方：开放泛型声明里的实参不是具体类型，而是 **VAR**（`0x13`）。比如 ``Dictionary`2<TKey, TValue>`` 这种还没实例化的声明，实参位置存的是泛型参数序号。VAR 不能解成具体类型，它要解成泛型参数的名字——`TKey` 或者 `TValue`。名字从泛型参数表里查。

所以渲染签名的时候，kind `0x13` 和 `0x15` 走的是两条完全不同的路：前者查名字，后者走三级链。

## 第7节 开放泛型为什么没有方法体

最后说一个和运行时直接相关的事。

方法指针表有 741,021 条，普查结果是：718,578 条非零，22,443 条是零，0 条越界。

那 22,443 个零是什么？一开始有人把它解释成"这些方法被 DCE 剔除了"。这个解释是错的。

真正的原因是 **generic sharing**。开放泛型方法——就是 ``Dictionary`2<TKey,TValue>.TryGetValue`` 这种实参还没定的方法——**没有单一的 native 实现**。运行期它靠共享的泛型代码加上类型元数据来分发，所以方法指针表里它只能是零。同理，abstract 方法、没有方法体的方法，也是零。

`Dictionary`2.TryGetValue` 的指针就是 0。而它的实例化版本（比如 ``Dictionary<int,string>.TryGetValue``）的代码在另一张表里——genericMethodPointers。

所以：**零不是缺损，是语义**。这个判断在后面成了方法指针表的一个守护——如果哪次普查零的个数不是 22,443，就说明基址或者掩码出问题了。

## 第8节 收获

这一篇讲的是"类型"这件事在 il2cpp 里是怎么表示的。回头看，有三个点值得记住：

第一，**typeArray 在 exe 里，不在 metadata 里**。这个反直觉的事实，是很多"我按标准流程走为什么不行"的根源。

第二，**别拿 stock 文档套语义**。kind 的数值可能对得上，含义可能完全不同。锚点说了算。

第三，**泛型实例化是一条跨三个存储位置的三级链**。它复杂，但它也是最好的验证器——因为任何一个偏移算错，链条都会断得很明显。

下一篇换个口味，讲失败。这个项目里被否掉的假设有十八条，每一条都记了"为什么死"，我觉得那才是这个项目最有价值的部分。
