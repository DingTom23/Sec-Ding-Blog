---
date: 2026-12-04T23:07:39+08:00
title: 第 08 课｜C 整数转换、截断、扩展与混合比较
categories:
  - 计算机组成原理
tags:
  - 计算机组成原理
---

这一课非常实用。你写 C/C++、看汇编、做逆向时都会遇到。

我们主要解决三个问题：
1. 不同整数类型究竟有多少位？
2. 整数从一种位宽转换到另一种位宽时发生什么？
3. 为什么 -1 < 1U 居然是 false？

## 一、C 的整数类型与位宽

先认识几个常见整数类型：

| 类型 | 常见位宽 |
| :--- | :---: |
| `char` | 8 bit |
| `short` | 16 bit |
| `int` | 32 bit |
| `long` | 32 或 64 bit |
| `long long` | 64 bit |


注意：这是常见平台的情况，不是所有 C 实现都必须采用这套位宽。

例如：
- Linux x86-64 通常采用 LP64：long 为 64 位。
- Windows x64 通常采用 LLP64：long 为 32 位。
考试时，题目给多少位，就按照多少位计算。

另外，signed 和 unsigned 的区别不是占用空间不同，而是解释和运算规则不同。


## 二、截断（Truncation）

假设有一个 16 位整数：
```text
00010010 00110100
```

现在将它转换成 8 位整数。
怎么办？
直接保留低 8 位：

**16 位 → 8 位**

| 高 8 位 | 低 8 位 |
| :---: | :---: |
| `0 0 0 1 0 0 1 0` | `0 0 1 1 0 1 0 0` |
| ❌ **丢弃** | ✅ **保留** |

↓

**截断后的结果：**

$$
\text{二进制：} \texttt{00110100} \quad \text{十六进制：} \texttt{0x34}
$$

例如：
```c
unsigned short a = 0x1234;
unsigned char b = a;
```

在常见的 8 位 char、16 位 short 平台上：
```text
a = 0x1234
b = 0x34
```

对于转换为无符号整数，结果按目标位宽取模。

\[b=0x1234\bmod 2^8=0x34\]

## 三、符号扩展与零扩展

这两个概念非常重要，逆向时也经常见到。

假设一个 8 位位串：
```text
11110110
```

我们希望将它扩展到 16 位。

#### 1. 符号扩展（Sign Extension）

如果原来是有**符号补码**，扩展时复制最高位，也就是符号位。

```text
11110110
↓
11111111 11110110
```

原来是负数，扩展后仍然是同一个负数。

\[11110110_2=-10\]
\[1111111111110110_2=-10\]

#### 2. 零扩展（Zero Extension）

如果原来是**无符号整数**，扩展时高位补零。
```text
11110110
↓
00000000 11110110
```

此时：
\[11110110_2=246\]

一句话记忆：
- 有符号负数扩展：复制符号位。
- 无符号数扩展：高位补零。

注意，这里讲的是机器层面的典型转换方式。C 语言对超出目标有符号类型范围的转换还有标准层面的规则，不能把所有转换都简单理解成无条件保留低位。


## 四、有符号与无符号混合运算

这是本课最容易出错的地方。

来看一个 C 表达式：

```c
int a = -1;
unsigned int b = 1;

printf("%d\n", a < b);
```

你觉得结果是什么？
很多人会认为：

\[-1<1\]

所以结果应该是 **true**。
但实际上：

```text
0
```

为什么？
因为 C 会进行通常算术转换（Usual Arithmetic Conversions）。
在这里，a 是 *int*，b 是 *unsigned int*。
当它们进行比较时，a 会转换为 *unsigned int*。
假设 *int* 为 32 位：

哦，这个地方讲一下，为什么是 int -> unsigned int，而不是反过来


因为 unsigned int 能表示的正整数范围，比 int 大，**C 语言为了保证转换规则能够覆盖所有可能的值，规定这里将 int 转换为 unsigned int。**

1. 先看两种类型的范围
假设两者都是 32 位：

| 类型 | 最小值 | 最大值 |
| :--- | :---: | :---: |
| `int` | -2,147,483,648 | 2,147,483,647 |
| `unsigned int` | 0 | 4,294,967,295 |

注意：
- int 可以表示负数。
- unsigned int 不能表示负数，但能表示更大的正数。

2. 为什么不能反过来转换？

假设：
```c
int a = -1;
unsigned int b = 1;
```

如果把 b 转换成 int，那么当 b 的值是：
```cpp
4294967295
```

就超出了 int 的表示范围。

但反过来，把 a 转换为 unsigned int，所有 int 的值都有对应结果。

**因为 C 规定，有符号整数转换为无符号整数时，结果按照模 \(2^{32}\) 计算。**
所以所有 int 值都能转换成 unsigned int 的合法值。

记住一个关键点
不是因为 a 是负数，所以才转换它。
而是因为 C 语言根据两个操作数的类型和转换等级决定转换方向。

*回到主题*

假设 int 为 32 位：

\[-1\rightarrow 0xFFFFFFFF\]

然后比较：

\[4294967295<1\]

显然为 false。

这里有个非常重要的规则：

**同等级的 signed int 与 unsigned int 混合运算时，signed 一方通常会转换为 unsigned。**

实际判断时还要考虑整数提升（Integer Promotions）以及通常算术转换的完整规则，不能仅凭变量声明就直接比较原始位串。

哦至于整数提升暂时先不讲了，以后可能在这加上

## 五、例题

看下面的程序：

假设：
- short：16 位。
- int：32 位。
- unsigned int：32 位。
- 使用二进制补码。


```c
short s = -2;

unsigned int u = s;
unsigned short v = s;

s < 1U
```

**第一步：求 s 的位串。**

\[-2=0xFFFE\]

**第二步：转换成 *unsigned int*。**

先将 *short* 提升为 *int*，这时候仍然是 −2。
接下来再转换 *int* 为 32 位 **unsigned int**：

\[u=2^{32}-2\]

十六进制：

\[u=0xFFFFFFFE\]

**第三步：转换成 unsigned short。**

\[v=2^{16}-2\]

十六进制：

\[v=0xFFFE\]

**第四步：判断 s < 1U。**

1U 是 unsigned int。

s 先提升为 int，再转换为 unsigned int：

```text
s = 0xFFFFFFFE
1U = 0x00000001
```

比较：

\[4294967294<1\]

结果：

\[\boxed{false}\]

这道题最重要的不是算出数字，而是记住：

先确定类型转换，再进行比较。

*PS: 为什么要整数提升（Integer Promotions）？*
**C 语言把 char、short 这类较小整数类型主要作为存储类型，而整数运算通常提升到 int 或更高等级的类型进行。**

1. 避免小整数类型直接参与运算
```cpp
unsigned char a = 250;
unsigned char b = 10;

int c = a + b;
```

你可能以为：

\[250+10=260\]

但 unsigned char 通常只有 8 位，最大值是 255。

如果直接按照 8 位无符号运算，就会发生**溢出回绕**：

\[260 \bmod 256=4\]

而 C 语言实际上会先进行整数提升：
```text
a: unsigned char
       ↓
     int

b: unsigned char
       ↓
     int

int + int
    ↓
结果为 260
```


所以：
```c
c == 260
```

2. 为什么偏偏选择 int？

主要有三个考虑：
- 运算效率： int 是 C 语言定义的基本整数运算类型，历史上也通常对应处理器较自然的整数运算宽度。
- 运算一致性： 避免不同宽度的小整数进行运算时产生大量特殊规则。
- 表达能力： 只要 int 能表示原类型的全部值，就可以用 int 进行运算，减少小类型自身的范围限制。

注意，这是一套语言规则，不意味着现代 CPU 必须真的执行一次物理转换。编译器可以优化掉实际转换指令。

例如在常见的 32 位 `int` 环境：

| 原类型 | 提升结果 |
| :--- | :---: |
| `signed short` | `int` |
| `unsigned short` | `int` |
| `signed char` | `int` |
| `unsigned char` | `int` |

这里的 unsigned short 能提升为 int，正是因为 32 位 int 能容纳它的全部取值范围。

记住一句话：

**小整数类型主要用于节省存储空间，而整数提升让它们参与运算时遵循统一的整数运算规则。**

还有一个特别容易混淆的地方：

**整数提升不会改变原变量的类型！**

```c
unsigned short v = 100;

int x = v + 1;
```

这里 v 仍然是 unsigned short，只是表达式 v + 1 中的 v 被提升成了 int。

那如果是

```c
short b = 100;
short c = 200;

double a = b + c;
```

这样，也是先把 b，c 转成 int 然后再转double吗？

对的！
表达式 b + c 的类型是 int。

实际经历三个步骤

1. 整数提升（Integer Promotions）
```text
short b → int
short c → int
```

2. 执行加法
此时表达式相当于：
```c
int + int
```

所以：

\[100+200=300\]

表达式 b + c 的类型是 int。


3. 赋值转换（Assignment Conversion）

最后才把计算结果转换为 double：

```text
int 300 → double 300.0
```

**这里有个特别重要的坑**
如果你希望在加法阶段就使用浮点运算：

double a = (double)b + c;

那么过程就变成：

```text
b → double
c → double（通常算术转换）
       ↓
 double + double
       ↓
 double
```

**注意：赋值目标的类型，不会反过来决定右侧表达式的运算类型。**


## 六、用代码验证

```c
#include <stdio.h>

int main(void) {
    short s = -2;

    unsigned int u = s;
    unsigned short v = s;

    printf("u = %u\n", u);
    printf("v = %u\n", v);
    printf("s < 1U = %d\n", s < 1U);

    return 0;
}
```

预期输出：

```text
u = 4294967294
v = 65534
s < 1U = 0
```

这也是为什么在逆向时，不能只看到 \(0xFFFFFFFF\) 就认定它一定是 −1。

你还得知道它使用的是什么类型、位宽，以及当前指令如何解释它。


课末考核

假设 short 为 16 位，int 和 unsigned int 为 32 位，采用二进制补码。

```c
short s = -10;
unsigned int u = s;
```

\(-10 = 0xFFF6\)
0xFFF6 -> 0xFFFFFFF6
