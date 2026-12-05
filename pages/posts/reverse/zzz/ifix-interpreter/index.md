---
title: IFix：把热更解释器拆开看
date: 2026-12-05T11:05:00+08:00
categories:
  - 逆向研究
tags:
  - RE
  - ghostwritten-by-AI
---

> 本文是逆向研究笔记的公开版，具体地址已隐去，只保留数字、结构和方法论。

## 第0节 一个奇怪的数字：32,710

2026-11-28 深夜，在 `GameAssembly.dll` 里扫一条指令形态，命中 32,710 处。

当时的结论写得很大胆："游戏几乎全部 managed 方法是解释执行的，native 码只剩 il2cpp 运行时、网络和 Unity 接口层。"

这个结论后来被推翻了——`il2cpp` 段实测有 428.5MB 的可执行代码，74 万个方法指针，壳只占一成多。但那 32,710 个壳是真实存在的，它们背后是一整套解释器。这篇就讲这套解释器。

## 第1节 它是 InjectFix，不是 HybridCLR

框架身份是从二进制字符串里实锤的：`IFix.Core.PatchManager`、`IFix.Core.VirtualMachine`、`IFix.Core.WrappersManager`。

这是腾讯开源的 **InjectFix**（简称 IFix）的深度定制 fork。不是 HybridCLR，也不是从零自研。

"深度定制"体现在哪儿？上游的 `enum Code` 有 181 项，编号和这里**完全对不上**：上游的 `[61]` 是 `Shl`，这里的 op61 是 `ldc.r8`；上游的 `[3]` 是 `Ldloc`，这里的 op3 是绝对分支。

所以语义词汇表可以借用（`Ldarg`、`Ldloc`、`Br`、`Call`、`CallExtern`、`Ldstr`、`Newobj`、`Ldfld` 这些名字都在），但编号必须按这个 build 的 handler 逐一重定。一共 191 个槽。

## 第2节 调用链：壳 → 封送 → 解释器

一个被 patch 的方法，运行时是这样走的：

```text
薄壳（每个 hotfix 方法一个）
  从 master 对象读 T 表
  取出 record = T[idx]
  跳到通用封送壳

封送壳
  M = record 里的上下文
  blob = blobTable[M 里的 midx]
  call 解释器主循环

解释器（83,815 字节）
  [blob+0] == 5 校验，不符就抛异常
  ip = blob+8
  循环：取 opcode，查跳转表，步进
```

几个关键点：

T 表的偏移是整个壳体系的锚点。master 对象在 `.data` 里，它的某个字段指向 T 表，T 表的每个元素是 record。

record 的布局：`+0x10` 是 objref（非 0 就先压栈）、`+0x18` 是 M、`+0x20` 是 midx。全壳变体另外还有 `+0x24` 和 `+0x28` 的返回值形态标志。

解释器函数有八万多字节，Hex-Rays 直接拒绝反编译，是手工反汇编出来的。跳转表有 191 个 int32，自相对。

## 第3节 blob 的格式

方法体（blob）的头部只有两个字段：

```text
+0  dword   必须 == 5，否则解释器直接走抛异常路径
+4  dword   packed u16×2：maxStack（低 16）| localsCount（高 16）
+8  起      指令流
```

那个 `5` 是格式版本标记（对应上游的 `StackSpace`）。上游 InjectFix 没有这个头，它是定制加载器 repackage 的时候写进去的。

有意思的是，这个 `5` 成了后面一场大规模搜索的起点——因为解释器对它是硬校验，不符就抛异常，所以"blob 一定存在"这个推论看着特别稳。那场搜索后面单独写一篇。

## 第4节 指令：8 字节，但不止 8 字节

基本单元是 8 字节：

```text
+0  int32  Code     opcode
+4  int32  Operand  操作数
```

191 个槽里，127 个有独立的 handler，33 个走默认 handler（和越界同一个地方）。

那 33 个默认码是有讲究的：10 个 `FAKE_OP`、1 个 `StackSpace`、18 个上游没有 case 的、5 个上游标注不支持的（`Sizeof`、`Conv_I`、`Conv_Ovf_U`、`Mkrefany`、`Refanytype`）。一个不多一个不少。

**但不能按 8 字节平推。** 宽常量类的指令占 16 字节：op61（`ldc.r8` 家族）的 handler 读 `qword [ip+8]`，然后做两次 `add ip, 8`。`Ldc_I8`（80）和 `Ldc_R8`（61）都是这样，`Ldc_R4`（118）的立即数在 4 字节 operand 里所以还是 8 字节。

这个布局是从上游继承的——上游 `case Code.Ldc_R8` 就是读 `*(double*)(pc+1)` 然后 `pc++`，常量占下一整个指令槽。

分支也有个坑：**分支目标是相对当前指令的**，不是相对下一条。计算形态是 `lea r12, [r12+rax*8]`。

## 第5节 栈槽 12 字节，tag 决定语义

求值栈的每个槽是 12 字节：

```text
+0  int32  Type     类型标签
+4  8 字节  payload  值
```

Type 的取值是 0 到 10：Integer / Long / Float / Double / Ref / StaticFieldRef / FieldRef / ChainFieldRef / Object / ValueType / ArrayRef。

这里有个设计上的巧妙之处，也是一个大坑：**很多 opcode 共享 handler，而分派键是栈槽的 Type，不是 opcode**。

比如 `Ldind` 这一族 12 个 opcode 共用一个 handler，那个 handler 内部拿栈槽的 Type 再查一张 7 项的二级表。`Stind` + `Stobj` 9 个共用另一个。`Conv_Ovf_*` 先按 Type 分 0 到 3，再看有没有符号。`Cgt_Un` 用一张 10 项的表。

二级表一共 36 张。

所以光看 opcode 名字，你没法知道一条指令实际干了什么——得看它操作的那两个栈槽的 Type。离线反汇编器必须把 Type 的传播也算出来。

## 第6节 M 上挂的几张表

M（image/module 上下文对象）身上挂着一堆表，不同 opcode 家族的操作数索引到不同的表上：

| 偏移 | 内容 |
| :--- | :--- |
| `M+0x28` | 方法/字段的元数据对象数组 |
| `M+0x30` | 异常处理表，branch 家族穿越时按它调整 ip |
| `M+0x48` | 类型系统对象，旁边挂 16 字节 entry 数组 |
| `M+0x70` | native 目标表，call-native 系 opcode 的索引目标 |
| `M+0x78` | 嵌套指针数组，按帧状态二次索引 |
| `M+0x88` | 解释器 blob 表，裸指针数组 |

`M+0x88` 那张表特别重要：壳里的封送代码和解释器内部的 `call` opcode，用的是**同一张表、同一个索引宽度**。两边互相印证，所以那条 `blob = *( *(M+0x88) + 8*midx )` 的公式可以确定。

## 第7节 踩过的五个坑

写离线反汇编器的时候，这五条每一条都让人返工过：

**第一，分支基准是当前指令。** 不是下一条。

**第二，宽常量占 16 字节。** `Ldc_I8` 和 `Ldc_R8` 都是。

**第三，`Ldind_I1` / `Ldind_I8` 的宽度由地址 tag 加字段/元素类型决定，不由 opcode 名决定。** 名字里的 `I1`、`I8` 不是"读 1 字节"的意思。

**第四，narg 和 localsCount 要乘 12，不是 8。** 栈槽是 12 字节的。

**第五，非法类型的行为不一致。** `And`、`Xor`、`Or`、`Shl`、`Shr`、`Shr_Un` 遇到非法 Type 抛异常；`Not`、`Mul_Ovf_Un`、`Div_Un` 走 Nop 直通；`Rem_Un` 落到另一个地方。这不是设计，是没写完。

## 第8节 解释器机器是 per-thread 的

解释器给每个线程 lazily 创建一台"机器"：

- 求值栈，`GlobalAlloc 0x1E000` = 122,880 字节 = 10,240 个 12 字节槽。
- objref 数组，也是 10,240 项，是 GC 可见的对象引用影子栈。压入的时候带类型校验。
- 16 字节的 frame 链节点。

栈上限检查是 `已用槽 + counts + 2 ≤ 0x2801`，也就是 10,241。

## 第9节 OS 服能不能绕过——不能

既然 CN 端被壳和 packer 包着，那国际服（OS）端会不会干净一点，能不能从那边绕过去？

答案是不能，而且这个判断做得很扎实：

- OS 同样带保护节。
- 壳的数量：OS 32,712 个，CN 32,706 个。
- 封送壳：OS 和 CN 热路径 237 字节**零差异**，整个函数只多一个异常码。
- 解释器两端各有一个，结构同构。
- 两端全段扫 blob 头，0 个候选。

保护节逐段差异率是 61% / 98% / 91%——容器是 per-build 的，所以选一端研究就够了，没必要两头跑。

顺带修了一个旧笔记里的转写错：T 表偏移两端其实是一样的。

## 第10节 还没确定的

这一篇里有几处是"上游推断"或者没实锤的，列出来免得后面的人当结论用：

- `query_pre_ifix` 的生产 URL、hash 输入、响应写盘函数，都没实锤。
- 泛型 `readMethod` 分支、非空 anonymous slot 段、`Newobj` 低 16 位目标表、VM 内 methodId 到表的精确偏移——这几处是按上游推的。
- `Ldfld` / `Stfld` 负 operand 的匿名索引变换在 helper 里没展开。
- `Throw` / `Rethrow` / `Box` 的异常路径没逐条对照上游。

## 第11节 收获

拆解释器这件事，最有价值的不是那些 opcode 编号——编号是这个 build 独有的，换版本就废。

真正值得记住的是两条：

**第一，"共享 handler + 类型标签分派"这种设计，会让"按 opcode 名字理解语义"完全失效。** 你必须把数据流也还原出来，才能知道一条指令实际在干什么。

**第二，格式是定长的，但有例外。** 定长 8 字节的指令流听起来很友好，实际操作的时候必须有一张"opcode → 单元数"的长度表。靠固定步长平推，一定会错位，而且错位之后不会报错，只会解出一堆看着像指令的垃圾。
