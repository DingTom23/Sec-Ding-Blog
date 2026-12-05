---
title: 换 build 不搬偏移：版本迁移和跨项目迁移
date: 2026-12-05T10:12:00+08:00
categories:
  - 逆向研究
tags:
  - RE
  - ghostwritten-by-AI
---

> 本文是逆向研究笔记的公开版，不含任何本 build 专属常数。

## 第0节 一句话的规则

**公式全部重推，偏移一个不搬。**

下一个版本里，唯一可以假设不变的是"形状"——表还存在、掩码还属于同一个家族、消费循环的结构没变。除此之外的每一个常数都必须重新导出。

这条规则听起来很保守，但它是唯一能活过版本更新的做法。因为对面每次更新都会重掷所有混淆常量：公式可能改、头和记录的字段偏移可能改、字段顺序都可能改。你把旧偏移搬到新版本上，不会报错，只会给出一堆似是而非的结果。

## 第1节 迁移的流水线

`relocate.py` 是这条流水线的驱动。跑单顺序是五步：

```text
1. python tools\relocate.py --selftest     # 对当前 build 必须 exit 0，逐字节一致
2. 换 build：把新 exe / metadata / startup 的路径填进 relocate.py 顶部常量
3. python tools\relocate.py                # 产出 state.relocated.json + diff 报告
4. 任何 FAIL 的槽位：回 IDA 对新 exe 重读 hdr 槽位的消费指令，重拟常数，填回 EXPECT 重跑
5. 全绿之后才允许 validate.py 切到新 build；validate 不过，不许更新 state.json
```

注意第 4 步：**FAIL 的槽位是回 IDA 重读消费指令，重拟常数**，不是在旧常数上加个差值。加差值这种"聪明"的做法在混淆常量轮换面前是无效的——新常数和旧常数之间没有关系。

整个迁移分四个阶段：

**P1，找 header 全局。** 在 exe 里搜 `MHY\0` 魔数，看谁拥有它。这个 `0x210` 字节的头是一切表基址的开关。

**P2，重解 hdr 槽位。** 每个槽位是一条 `(op, K) -> decoded` 的变换。新增表的时候槽位号会变——按消费指令重拟，**不按位置继承**。

**P3，重解 per-index 掩码。** `solve_masks.py` 有三个族的校验器。仿射族（xor/add/sub）一个锚点就能解，然后用全部锚点验证；乘加族和 64 位移位族只能从新 build 的消费指令里重读常数，而且表要过至少 3 个锚点才接受。

**P4，验结构不变量。** 这些是新 build 也必须成立的，否则说明形状变了，得重新推：

```text
ΣmethodCount == 方法表条数
ΣfieldCount  == 字段表条数
typeDefs 的尾巴 == nestedTypes 的头
events 的尾巴   == table14 的头
params 的尾巴   == fields 的头
genericParams 的尾巴 == body EOF
methodPointers 全是零或者落在 il2cpp 段里（零杂讯）
```

## 第2节 预期会失效的地方

| 会失效的 | 症状 | 怎么办 |
| :--- | :--- | :--- |
| 尺寸 / 计数公式 | validate 的普查断言 FAIL | hdr 槽位重拟（P2） |
| 段位移 | RVA 全废但比例一致 | 重读 PE 节表；methodPointers 的文件偏移会变，表内容不变 |
| 新增表 | 覆盖图里出现新洞 | 先标 hole，语义另立项 |
| 掩码常数轮换 | 字符串、方法名全乱 | P3 重解；**不许**在旧常数上加差 |
| il2cpp 段改名或拆分 | methodPointers 越界 | 判据改成"指针落在可执行节"，不看节名 |

最后一条值得多说一句。判据从"节名叫 il2cpp"改成"指针落在可执行节"，是因为节名是对方想改就能改的，而"这段内存可执行"是它改不掉的——它总得把代码放在能执行的地方。

## 第3节 跨项目迁移：哪些能带走

上面是同一个游戏换版本。那换一个游戏呢？比如同厂家的另一个游戏，或者别的厂家的定制 IL2CPP。

原则一样，但"能带走"和"必须重推"的分界要写清楚。

**能带走的（方法层）：**

双 blob 的识别方法。`MHY\0` 魔数找主 blob，body skip 用启发式（这个 build 是 global 跳过 `0x210`、startup 不跳过，通过打开 blob 的那个函数的两个槽位区分）。

header 全局 xref 法。找存 body 指针的全局，xref 全列，逐函数抄 `[hdr+imm]` 加紧随的 xor/add/sub。盲扫无效，xref 必中。

掩码家族的分类和求解。按形态归族：per-index 的 `mask(i)`、常量 K、哨兵值。先立锚点断言再解；抄得出的抄伪代码，抄不出的上 z3。

锚点选择规则。语义可独立判定的条目：`System.Object`、`Int32`、`String`、`Dictionary`2`、`.ctor`、`Equals`、`TryParse`、`mscorlib.dll`、`Assembly-CSharp.dll`、`TKey`、`TValue`。锚点必须跨表交叉——方法的 declaringType 落进已解的类型区间，才算闭环。

边界拟合。`base + count*stride == 下张表的基址` 精确邻接，加上 `Σcount == 行数` 恒等式，两条都过才定界，不目测。

账本纪律。`state.json` + `validate.py` + superseded/deferred 这一整套原样搬。

覆盖率先行。全区域先分 asserted / suspected / padding / hole，先普查后语义。

**必须重推的（目标相关）：**

每一个常量、每一条掩码公式、每一个哨兵值、每张表的 stride、记录布局、image 边界。

字符串段的编码：长度前缀在哪（本 build 是高字节）、是不是 UTF-8、有没有块掩码流。

typeArray 的 kind 值域。本 build 是 `0x01` 到 `0x1E`，其中 `0x15` 是 GENERICINST、`0x13` 是 VAR、`0x1E` 是 MVAR。新 build 得重数。

registration 对象的布局。**标准的 `Il2CppMetadataRegistration` 字段顺序不可照抄**——本 build 里只有 types 和 genericInsts 两对，fieldOffsets、methodPointers、invokerPointers、methodSpecs 全都缺席。

混淆侧的行为。`<Module>` 可能被改名，靠它扫边界会 off-by-one。mscorlib 可能被裁剪（`MarshalByRefObject` 缺席，`Stream`、`BinaryReader` 直接挂 Object）。

进程名、段名、段 RVA、导出表——全部重查，不照抄。

## 第4节 前 24 小时清单

真要迁移到一个新目标，按这个顺序做，跳步必返工：

1. **哈希。** 三个二进制算 SHA-256，写进 `build{}`，validate 第一段就验它，换版本直接 abort。
2. **header 全局。** xref 法找存 body 指针的全局，列出全部读者函数，落成 `header_readers.md`。
3. **字符串解码器。** 在 4 个锚点上确认（`mscorlib` + 两个混淆名 + 一个已知方法名），先把长度前缀的位置定死。
4. **类型表 stride。** 往前数 `System.Object` 落在哪，stride × index 命中锚点即定；同时确认 index 0 是 `<Module>`（或者它的改名替身）。
5. **方法表和字段表。** 零误差边界拟合——候选的 stride × count 必须让 `base + count*stride` 精确等于下一张表的基址，而且 `ΣmethodCount` / `ΣfieldCount` 恒等成立。
6. **普查。** 覆盖图全区域分类完成之后，再谈任何字段语义。

这六步里，前三步是"找到地图"，后三步是"验证地图"。顺序不能颠倒，因为第 4、5 步的锚点位置本身依赖第 3 步的字符串解码。

## 第5节 预期会撞上同样的墙

有两条几乎肯定会再遇到：

**字段偏移大概率同样缺席静态表。** 复跑那篇结案书的判法：找 stride-6 之类的表，锚点回代（`Int32.m_value` 应该是 `0x10`，`Vector3.x/y/z` 应该是 `0x10`/`0x14`/`0x18`），全灭就冻结，转运行时路径。

**方法名和参数名的掩码会是同族不同参。** 家族形态不变，求解管线不变，就是常数全换。

## 第6节 收获

这一篇的核心其实是一句话：**把"结论"和"得出结论的方法"分开保存。**

结论（常数、偏移、公式）是易腐的，一次更新就全废。方法（怎么找 header、怎么选锚点、怎么定界、怎么裁决）是耐用的，换个目标照样能用。

所以这个项目里最重要的产物不是 `dump.cs`，是 `validate.py` 和那套账本。前者 96MB，换个版本就是一堆废纸；后者一千多行断言，换个版本只需要改常数。

下次做类似的事情，一开始就该想清楚：现在写的这个东西，是结论还是方法？结论要标清楚"仅对某某 build 有效"，方法要写得能被人拿去用。
