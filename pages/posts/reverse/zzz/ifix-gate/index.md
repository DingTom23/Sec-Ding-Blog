---
title: 补丁门就是 InjectFix：T 数组不是方法指针
date: 2026-12-05T11:06:00+08:00
categories:
  - 逆向研究
tags:
  - RE
  - ghostwritten-by-AI
---

> 本文是逆向研究笔记的公开版，具体地址已隐去，只保留数字、结构和方法论。

## 第0节 一个假说

`master+0x46560` 那张 T 数组，我们已经知道它和 IFix 的 wrapper 有关。当时有个很自然的假说：

**T 数组的每个槽里存的是一个 wrapper 方法的指针。** 也就是说 `T[id]` 是一个函数地址，门控代码拿到它就 tail-jump 过去。

这个假说听起来很顺：壳的方法体里跳到 T 表，取一个槽，然后跳过去——不是函数指针是什么？

## 第1节 判决：证伪，但……

判决是：**假说证伪，但"门/T 与 IFix 是同一套"成立，而且比原来更强。**

更强的结论是：米哈游的补丁门和 T 数组，就是 **Tencent InjectFix 注入模式的编译产物**。不是"借鉴了 IFix 的思路"，是同一套东西被 il2cpp 编译了一遍。

## 第2节 上游逐条对上

把上游 InjectFix 的三个源文件拉出来逐条对：

- `CodeTranslator.cs` 2823 到 3145 行
- `WrappersManager.cs`
- `FileVirtualMachineBuilder.cs` 572 到 584 行

对上的东西：

| 上游 | 这个 build 里 |
| :--- | :--- |
| wrapper 类 `IFix.ILFixDynamicMethodWrapper` | 在，方法名 `_GW_n` |
| 静态 `wrapperArray` | 在，27 张 per-assembly 的 |
| `.cctor` 装**零长数组** | 在，两个 native writer 之一 |
| `GetPatch(id)` = `ldsfld; ldarg.0; ldelem.ref` | 在 |
| `CreateWrapper` | 在 |
| `InitWrapperArray(len)` | 在，另一个 native writer |
| `__Gen_Wrap_<n>` 按签名去重 | 在，26,645 个 wrapper 对 190,868 个门 id |

最后一行是理解尺度差的关键：上游按方法签名生成 wrapper，**签名相同的共用一个 wrapper**。所以 wrapper 的数量远小于被 patch 方法的数量。CoreBase 1,127 个方法只生成 348 个 wrapper，Foundation 2,104 个只生成 415 个。

## 第3节 T[id] 是托管对象引用

那 T 数组的槽里到底存的是什么？

**托管对象引用。** 元素类是 `qword_1852716C0`，元素基址 `+0x20`，每个槽宽 8 字节——标准的 il2cpp 数组布局。

wrapper 方法本身是**门里硬编码的 tail-jump 目标**。门控代码不需要从 T 里读函数地址，它自己就知道往哪儿跳。T 里存的那个对象是 record，被当成 `this` 传进去：

```text
record + 0x10   捕获的 this
record + 0x18   VM
record + 0x20   methodId
record + 0x24 / +0x28   返回值形态标志
```

所以"T 槽 = wrapper 方法指针"这个假说错在：把"传进去的对象"当成了"跳过去的地址"。

## 第4节 27 张 per-assembly 的 wrapperArray

T 数组不是一个，是 27 个，每个程序集一张。

每一张都齐了四件套：`GetPatch`、`.cctor` 的零长写点、`InitWrapperArray` 的写点、门站点。

去重后的 id 合计 220,563 个。

（注意：27 这个数和"170 张 methodPointers 表"不一样。170 是全部程序集，27 是有被 patch 方法的那些。）

## 第5节 id = 该程序集 methodPointer 表位置 + 1

门的 id 不是随便一个数。它等于**该程序集 methodPointer 表里的位置 + 1**。

这条关系很有用，但也有个坑：**裸 id 有程序集歧义**。同一个 id 在不同程序集里指向不同的方法。所以判定一个 id 属于哪个程序集，是清洗工作的第一步。

## 第6节 gate id 清洗：7.28% 是错的

既然 id = methodPointer 表位置 + 1，那就有了一个绝对判官：

```text
table[g − 1] == 该函数的 VA   →   g 是真 id
```

用这个判官去清洗之前提取的 gate id：

| | 数量 |
| :--- | ---: |
| 总数 | 192,212 |
| 精确命中真 id | 190,868 |
| 需要修正 | 13,988（7.28%） |
| 其中真 id 根本不在候选里 | 8,226 |
| 跨程序集 | 380 |
| 非方法 | 964 |
| 修正后名字变了 | 1,626 |

**7.28% 是错的。** 而且有 8,226 条的真 id 压根不在 resolver 给的候选列表里——不是选错了候选，是候选集本身就缺。

错在哪？旧的提取方法是"取 first-site"（第一个出现的门）。而第一个门经常落在**被内联的共享 helper** 上——top old id `0x4CDB9` 出现了 511 次，显然不是 511 个方法共用一个 patch。

这个错误还解开了一个旧谜：m1/m2、m3/m4 这四个 VM 函数"id 相同"，之前被解释成"泛型共享双实例"。实际上就是两次 first-site 误提取。那个假说撤销。

## 第7节 master+0x30AD8 不是 T 数组族

`master+0x30AD8` 这个偏移，一度被当成 T 数组家族的一员。

它其实是 **pending 托管异常槽**：唯一写点，2,173 个读点。

顺着这个，激活判据也修正了：**length > 0 且 `T[id] != null`**，而不是"指针非 NULL"。因为 `.cctor` 会先装一个零长数组——指针非 NULL 不代表表里有东西。

## 第8节 另外三个被推翻的

同一轮里还有三个假说被推翻。

**E5 不是 IFix bootstrap。** 那个函数是 **登录参数表**（version / language / channel_id / sub_channel_id / platform / seed / token / rsa_ver / ext_info / psn_region）。底层是 `Dictionary.TryInsert`。

键是字面量缓存槽：87,661 个——正好是字面量总数。兄弟函数拼 `baseUrl + "?" + String.Join("&")`。URL 种子是一个测试服的 dispatch 地址。

**壳-体模型不是通用结构。** 全机 1,383,625 个 RUNTIME_FUNCTION 里，156,359 个（11.30%）带异常处理；241,076 个 try 对 241,076 个 catch，严格 1:1；99.96% 的 catch 类型是 `Il2CppExceptionWrapper`；57,375 个 try 段只有 5 字节，也就是包了单条 call。

看着像"每个壳外面都包一个 try/catch"对吧？但 `catch → master+0x30AD8` 的只有 131 个函数，严格形态（单 call + 错误槽）的只有 4 个父函数，18 个 VM 函数里只有 3 个被 try 包着。

**结论：壳-体模型只对 m4 成立，不是 VM 集合的通用结构。**

**`*(CTX+0x46560)` 不是类型表。** 那篇笔记把它当成 `Il2CppType*` 数组。真正的 types 表在 exe 里；另一个是 E8S08 上下文节点表。

误解的根源很有意思：两张表都是 16 字节一条，tag 都落在 il2cpp 枚举值上。光看形状分不出来。

## 第9节 一条方法论修正

这三次推翻合起来，有一条共同的方法论教训：

**全机通用的热更门 ≠ IFix 成员。**

登录参数表、异常槽、T 数组——它们都是"全机通用的基础设施"，被很多代码路径引用。但"被很多代码引用"不说明它属于 IFix。

判断一个结构是不是 IFix 的成员，要看上游的对应物：上游有 `WrappersManager` 才有 T 数组，上游有 `PatchManager` 才有装载链。对不上的，就不是。

## 第10节 收获

这一篇是"假说证伪之后得到更强结论"的案例。

"T 槽是方法指针"错了，但纠正它的时候，我们发现门、T 数组、wrapper 类、`InitWrapperArray`、`GetPatch` 全都能和上游源码逐条对上——这比原来的假说强得多：原来只知道"这里有套热更机制"，现在知道"这是 InjectFix 的编译产物，可以拿上游源码当文档读"。

还有一条：**first-site 提取法有系统性偏差。** 7.28% 的错误率，在 19 万条里就是 1.4 万条错数据。这类错误不会报错，只会让你在后面的推理里不断遇到"这个方法怎么对不上"的怪事——m1/m2 同 id 那个谜就是这么来的。

所以任何"取第一个出现的 X"的启发式，都要有独立的判官去验。这个项目里，判官是 `table[g−1] == 函数 VA` 这一行。
