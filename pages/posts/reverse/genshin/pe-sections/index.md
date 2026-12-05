---
title: PE 节表：三个地址域怎么换算
date: 2026-12-05T10:11:00+08:00
categories:
  - 逆向研究
tags:
  - RE
  - ghostwritten-by-AI
---

> 本文是逆向研究笔记的公开版，具体节表数值已按通用 PE 知识保留，目标特有的偏移已隐去。

## 第0节 为什么要讲这个

前面那些表，type 数组、methodPointers、泛型的 argv 块，全都在 exe 里。要读它们，第一步是把"内存里的地址"换成"文件里的偏移"。

这一关看着简单，但它是那种"错了不会报错，只会给你一堆垃圾字节"的地方。而且垃圾字节和正确字节长得一样——都是机器码。所以值得单独写一篇。

## 第1节 PE 头的三跳

PE 文件的结构是这么走的：

第一跳，文件偏移 `0x3C` 处有一个 u32，是 PE 签名（`PE\0\0`）的偏移。这个 build 里是 `0x78`。

第二跳，签名后面是 20 字节的 COFF 头，再后面是可选头。可选头的长度记在 `u16(pe+20)` 里。

第三跳，可选头后面就是节表。每条节表项 40 字节：

```text
+0x00  char[8]  name              节名
+0x08  u32      virtualSize       内存中实际大小
+0x0C  u32      virtualAddress    RVA，节在内存里的起点
+0x10  u32      rawSize           文件中对齐后的大小
+0x14  u32      rawPtr            文件偏移
+0x24  u32      characteristics   0x20000000 可执行 / 0x40000000 可读 / 0x80000000 可写
```

## 第2节 三个地址域

记死两条式子：

```text
RVA  = VA − imageBase                    // 本 build imageBase = 0x140000000
file = rawPtr + (RVA − secVA)            // 条件：secVA ≤ RVA < secVA + min(vsz, rawsz)
```

第一条好理解。第二条有个细节：上界用的是 `min(virtualSize, rawSize)`，不是 `virtualSize`。

为什么？因为 `rawSize` 是对齐到 `0x200` 之后的值，可能比 `virtualSize` 大；而 `virtualSize` 超出 `rawSize` 的那一截尾巴（BSS 那种只存在于内存里的数据）在文件里根本不存在，读到的是加载器补的零。用 `min` 是为了保证你算出来的文件偏移真的落在文件里。

还有一条规矩：**落不进任何节的 VA，返回 None，不要猜。** 这一条比看起来有用——泛型三级链里的 argv 指针、解坏的下标，都会在这里现形。`dump.py` 里的 `va2f` 就是这么写的，逐字抄用就行。

## 第3节 这个 build 的一个经验事实

这个 build 有个很方便的性质：**每个节的 `rawPtr − secVA` 都等于同一个常数**，连代码段都是。

所以从 RVA 换文件偏移可以直接减那个常数，不用去查节表。`TYPES_FILE = TYPE_RVA − 常数` 这种写法才成立。

**换 build 之前先验这一条。** 这种"碰巧对齐"的性质不是 PE 规范保证的，是链接器的行为，下次可能就不是这个数了。

## 第4节 节表实读

这个 exe 有 13 个节，寻址用得到的是前五个。它们的特征值（RVA、virtualSize、rawPtr、rawSize）都是 PE 标准字段，这里只说结构上的要点：

**`.text` 偏小。** 只有 33.8MB，装的是 native 引擎代码。

**`il2cpp` 节有 311MB**，装的是托管方法体。它的特征位（CODE | EXECUTE | READ）和 `.text` 一模一样——从 loader 的视角看，它就是代码。

这里有个容易困惑的地方：节名叫 `il2cpp`，看起来像个数据段，但它装的是代码。账本里把这种情况记作 "mislabeled CODE"。异常不在标志位上，在布局上：标准的 Unity 游戏是单个 `.text` 装一切，加上一个独立的 `GameAssembly.dll`；这个 build 是单体 exe，代码被劈成了两节，节的"名义"和它装的东西对不上。

**methodPointers 表在 `.rdata` 里。** 741,021 个 qword。type 数组也在 `.rdata`：约 10.5MB，占掉 `.rdata` 的一小半。

## 第5节 怎么验

验证的骨架长这样：

```python
import struct
exe = open(r"...\YuanShen.exe", "rb").read()
pe   = struct.unpack_from("<I", exe, 0x3C)[0]          # -> 0x78
nsec = struct.unpack_from("<H", exe, pe+6)[0]          # -> 13
secs = []
base = pe + 24 + struct.unpack_from("<H", exe, pe+20)[0]
for i in range(nsec):
    o = base + i*40
    vsz, va, rawsz, raw = struct.unpack_from("<IIII", exe, o+8)
    secs.append((va, vsz, raw, rawsz))

def va2f(va):
    r = va - 0x140000000
    for sva, vsz, raw, rawsz in secs:
        if sva <= r < sva + min(vsz, rawsz):
            return raw + (r - sva)

MP = 0x28A3AD0
m0    = struct.unpack_from("<Q", exe, MP)[0]
m2458 = struct.unpack_from("<Q", exe, MP + 2458*8)[0]
print(exe[va2f(m0):va2f(m0)+8].hex())
print(exe[va2f(m2458):va2f(m2458)+8].hex())
```

预期输出：

```text
c3 66 66 66 66 66 66 2e
56 57 48 83 ec 28 48 89
```

第一行是 `m0`。首字节 `c3` 是一条 `retn`，后面跟一串 `66` 是对齐用的 NOP。

第二行是 `m2458`（`Int32.TryParse`）。`56 57 48 83 ec 28` 拆开是 `push rsi; push rdi; sub rsp, 0x28`——一个教科书式的函数序言。

如果读出来是垃圾字节，那就是 `va2f` 算错了或者表基址错了，不用往别处想。

再加固一层：整张 methodPointers 做普查，零的个数、非零的个数、越界的个数、最小值，都固化成断言。

**两处要订正的**：

一是某份旧文档里说 `m0` 是 `Object..ctor`，这个身份已经改判了——`m0` 是另一个类型的 `.ctor`，`Object..ctor` 在很后面。不过"它恰好也是一条裸 `retn`"这个字节事实没变，所以上面那行输出还是对的。

二是旧文档里写的 il2cpp 节 RVA 上界有一个笔误。按节表 RVA 加 virtualSize 算出来的值才对，`offsets.ini` 里也是这个数。

## 第6节 收获

这一篇没什么方法论，就是两个教训：

**地址换算错了不会报错。** 它只会给你一堆看起来很合理的垃圾。所以涉及跨地址域的地方，要有独立的判据——比如"反汇编出来得是个像样的函数序言"。

**"碰巧成立"的性质要标出来。** 那种 `rawPtr − secVA == 常数` 的好用捷径，用的时候要记住它是经验事实，不是规范。下次换 build，第一件事就是重新验它。
