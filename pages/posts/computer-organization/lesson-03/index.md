---
title: 第 03 课｜从源代码到 CPU 执行
date: 2026-12-02T22:48:37+08:00
updated: 2026-12-05T16:53:08+08:00
categories:
  - 计算机组成原理
---

这节课我们解决两个问题：
- 一个 .c 文件是怎样变成可以运行的程序的？
- CPU 究竟是怎样从内存中取出指令并执行的？

## 一、程序的编译与链接

假设我们编写了一个 C 程序：

```c
#include <stdio.h>

int main(void) {
    int a = 3;
    int b = 5;
    printf("%d\n", a + b);
    return 0;
}
```

```Mermaid
graph TD
    F1["📄 **main.c**<br>源程序"]
    O1["**预处理 (Preprocessing)**<br>展开头文件、宏，处理条件编译"]
    F2["📄 **main.i**<br>预处理后的源程序"]
    O2["**编译 (Compilation)**<br>分析程序、优化并生成汇编代码"]
    F3["📄 **main.s**<br>汇编程序"]
    O3["**汇编 (Assembly)**<br>生成机器指令与目标文件信息"]
    F4["📄 **main.o**<br>可重定位目标文件"]
    O4["**链接 (Linking)**<br>解析符号、处理重定位、连接其他模块"]
    F5["⚙️ **main**<br>可执行文件"]

    F1 --> O1
    O1 --> F2
    F2 --> O2
    O2 --> F3
    F3 --> O3
    O3 --> F4
    F4 --> O4
    O4 --> F5

    %% 样式定义，让文件有框，操作无框（适配深色模式）
    classDef fileNode fill:#252526,stroke:#555,stroke-width:1px,color:#fff;
    classDef opNode fill:none,stroke:none,color:#bbb;
    classDef targetNode fill:#1e2a3a,stroke:#3b6a94,color:#fff;

    class F1,F2,F3,F4 fileNode;
    class O1,O2,O3,O4 opNode;
    class F5 targetNode;
```

你可以这样得到他们

```bash
gcc -E main.c -o main.i
gcc -S main.i -o main.s
gcc -c main.s -o main.o
gcc main.o -o main
```

平时直接执行 gcc main.c -o main，实际上就是让 GCC 驱动程序组织这些步骤。

为什么已经生成机器指令了，还需要链接？

哦，这里我们讲的多一点
实际上 CPP 链接啊引用啊很多东西
首先第一种 
```cpp
#include<xxx.h>
```

这种叫预处理，源代码层面的填充，也就是直接 copy 一份放到前面了，比如说

```cpp
//main.c
#include "math.h"

int main() {
    return add(1, 2);
}
```

之后就变成
```cpp
int add(int a, int b);

int main() {
    return add(1, 2);
}
```

**注意，add() 的具体实现并没有被填充进来，因为头文件中只有函数声明。**


编译器此时知道：
- 有一个叫 add 的函数。
- 它需要两个 int 类型的参数。
- 它返回一个 int 类型的值。
- 暂时不知道它的机器指令在哪里。

接下来分别编译、汇编 main.c 和 math.c，得到两个可重定位目标文件：

### 链接前：独立的目标文件

**`main.o`**
机器指令（示意）
```assembly
MOV EDI, 1
MOV ESI, 2
CALL ???   ; 未解析符号: add
RET
```

**`math.o`**
机器指令（示意）
```assembly
add:
MOV EAX, EDI
ADD EAX, ESI
RET
```
*(已知符号: add)*

↓

**链接器 (Linker)**
合并代码段、解析符号、处理重定位

↓

### 链接后：main 可执行文件

假设链接后的虚拟地址如下：

**`0x401000`**
```assembly
main:
MOV EDI, 1
MOV ESI, 2
CALL 0x401020   ; 已重定位到 add 的地址
RET
```

**`0x401020`**
```assembly
add:
MOV EAX, EDI
ADD EAX, ESI
RET
```

链接器实际上干了三件非常重要的事情：
- 段合并（Section Merging）：将不同 .o 文件中的代码段、数据段等进行组织和合并。
- 符号解析（Symbol Resolution）：找到 main.o 引用的 add 到底在哪里定义。
- 重定位（Relocation）：根据最终布局修正相关机器指令或数据中的地址、偏移量。

还有一个叫动态链接，我在这先占位吧，哈哈哈


**回到主题**，为什么已经生成机器指令了，还需要链接？
假设你有两个源文件：

```c
// main.c
extern int add(int a, int b);

int main(void) {
    return add(3, 5);
}
```

```c
// math.c
int add(int a, int b) {
    return a + b;
}
```

分别编译后，main.o 中已经有调用 add 的机器指令，但尚未确定 add 最终位于哪个地址。

链接器主要完成两件事：

**符号解析（Symbol Resolution）：**找到被引用的函数或变量的定义。

**重定位（Relocation）：**根据最终布局调整需要修正的地址或地址相关字段。

动态链接的程序还可能将部分符号解析和重定位留到加载或运行阶段。


## 二、可执行文件如何运行起来？

编译和链接结束之后，程序还只是磁盘上的一个文件。

编译和链接结束之后，程序还只是磁盘上的一个文件。
例如你执行：

```bash
./main
```

在典型 Linux 环境下，操作系统会建立或更新进程的运行环境，将可执行文件的相关段映射到虚拟地址空间，准备栈及必要的运行状态，并使 CPU 从规定的程序入口开始执行。

```mermaid
graph TD
    A["💾 **磁盘中的可执行文件**<br>ELF / PE 等文件格式"]
    
    A -->|"操作系统加载、建立映射"| B
    
    subgraph B ["进程的虚拟地址空间"]
        direction TB
        S1["栈 Stack"]
        S2["动态分配区域 Heap"]
        S3["数据段 .data / .bss"]
        S4["代码段 .text"]
    end
    
    B -->|"设置初始执行状态"| C["⚙️ **CPU 从入口地址开始取指**"]

    %% 颜色样式适配
    classDef default fill:#1e1e1e,stroke:#444,color:#fff;
    classDef mem fill:#2d2d2d,stroke:#555,color:#fff;
    class B mem;
    style S1 fill:#1e1b2e,stroke:#4a3b6a,color:#fff;
    style S2 fill:#1e2e1e,stroke:#3b6a3b,color:#fff;
    style S3 fill:#1e2430,stroke:#3b526a,color:#ff;
    style S4 fill:#1e2430,stroke:#3b526a,color:#fff;
```

到这里，操作系统和计算机组成原理就接上了。
操作系统负责准备执行环境，而 CPU 根据自身的硬件机制执行机器指令。

## 三、CPU 如何找到下一条指令？

首先认识四个重要寄存器，后面的课程还会反复遇到它们。

| 寄存器 | 英文全称 | 功能 |
| :---: | :--- | :--- |
| `PC` | Program Counter | 程序计数器，保存取指位置 |
| `IR` | Instruction Register | 指令寄存器，保存当前指令 |
| `MAR` | Memory Address Register | 存储器地址寄存器 |
| `MDR` | Memory Data Register | 存储器数据寄存器 |

注意区分：
- PC 保存指令的地址。
- IR 保存指令本身。
- MAR 保存要访问的存储地址。
- MDR 暂存与存储器交换的数据。

在 x86 中，逆向时经常见到的 EIP、RIP，就是对应的指令指针寄存器。

注意区分：
* `PC` 保存指令的地址。
* `IR` 保存指令本身。
* `MAR` 保存要访问的存储地址。
* `MDR` 暂存与存储器交换的数据。

在 x86 中，你逆向时经常见到的 `EIP`、`RIP`，就是对应的指令指针寄存器。


```mermaid
graph TD
    PC["PC (程序计数器)<br>0x1000"]
    MAR["MAR<br>0x1000"]
    MDR["MDR<br>指令 A"]
    IR["IR<br>指令 A"]
    CTRL["控制器<br>译码指令"]
    
    subgraph 主存
        M1["1000: 指令 A"]
        M2["1004: 指令 B"]
        M3["1008: 指令 C"]
    end
    
    PC --> MAR
    PC -->|地址| 主存
    MAR -->|地址| 主存
    主存 -->|指令数据| MDR
    MDR --> IR
    IR --> CTRL

    %% 样式适配
    classDef blue fill:#152238,stroke:#3b6a94,color:#fff;
    classDef gray fill:#252526,stroke:#444,color:#fff;
    classDef green fill:#1e2e1e,stroke:#4a8b4a,color:#fff;
    
    class PC,IR blue;
    class MAR,MDR,CTRL gray;
    class 主存,M1,M2,M3 green;
```

用计算机组成原理的**微操作（Micro-operation）**表示法，可以写成：


| 微操作 | 含义 |
| :--- | :--- |
| `MAR ← PC` | 将 PC 中的地址送入 MAR |
| `MDR ← M[MAR]` | 读取该地址的存储内容 |
| `IR ← MDR` | 将取得的指令送入 IR |
| `PC ← (PC) + L` | 更新顺序执行时的下一条指令地址 |

其中：
- ← 表示数据传送，而不是数学上的等于。
- (R) 表示寄存器 R 中的内容。
- M[A] 表示地址 A 对应的存储内容。
- L 表示指令占用的可寻址单元数。

上述过程是功能上的简化描述，实际硬件可以重叠执行部分操作，也不一定具有这些独立命名的寄存器。

占位，可以展开

## 四、CPU 怎么知道一条指令有多长？

这个地方值得单独讲一下，因为 PC 更新涉及一个非常重要的问题：指令的边界。

31 C0 90 B8 05 00 00 00

31 C0    XOR EAX, EAX
90    NOP
B8 05 00 00 00    MOV EAX, 5

x86 是变长指令集，CPU 的译码部件根据 ISA 规定的操作码、前缀、操作数字段等编码规则确定指令边界。

并不是内存给每条指令添加了结束标记。
而对于固定长度为 32 bit 的指令集模型，若采用字节编址，顺序取指时通常就是：

PC ← PC + 4

哦，这里我要给你讲讲为啥 32 bit是 +4 哈哈，你别不知道

首先 PC（Program Counter，程序计数器）存储的是指令的地址，而不是指令的编号。

在采用字节编址（Byte Addressing）的计算机中，每一个内存地址对应一个字节（8 bit）。

如果指令集规定每条指令固定为 32 bit，那么：

**32 bit = 4 Byte**

即每条指令占据四个连续的内存地址。

| 内存地址范围 | 字节内容 | 归属 | 对应的 PC 值 |
| :---: | :---: | :--- | :---: |
| `0x1000` ~ `0x1003` | 4 个 `8 bit` | **第一条指令 (32 bit)** | `PC = 0x1000` |
| `0x1004` ~ `0x1007` | 4 个 `8 bit` | **第二条指令 (32 bit)** | `PC = 0x1004` |

哦 8 bit 就是
0x1000 00110011 33
这样子的，存储的就是二进制数据

然后，我们为啥把 bin 转换成 hex 呢？其实你隐隐已经知道了，哈哈

$$
 2^4 = 16 
$$

4 个二进制位恰好能够表示 16 种不同的状态，而一个十六进制数字也恰好有 16 种取值！

callback！

因此，顺序执行时，下一条指令的起始地址就是当前指令的起始地址加 4：

$$
PC \leftarrow PC + 4
$$

| 编址方式 | 固定指令长度 | 顺序取指时 PC 的增量 |
| :--- | :---: | :---: |
| 字节编址 | 16 bit | +2 |
| 字节编址 | 32 bit | +4 |
| 字节编址 | 64 bit | +8 |
| 按 32 bit 字编址 | 32 bit | +1 |

PC 的增量取决于一条指令占据了多少个编址单位，而不是指令包含多少位。

对于变长指令集（例如 x86），则需要根据实际译码确定的指令长度计算下一条顺序指令的地址。

**回到主题！**

因此，考试中计算 PC 的变化时，要同时注意指令长度与编址单位。
如果执行的是跳转指令，那么下一条指令的位置还可能直接改变，而不是简单自增。

## 五、指令的完整执行过程

取指只是第一步。


- **IF | 取指 Fetch**
  根据 PC 取得机器指令

- **ID | 译码 Decode**
  识别指令功能、操作数及所需操作

- **EX | 执行 Execute**
  进行运算或计算有效地址

- **MEM | 访存 Memory Access**
  需要时读写数据存储器

- **WB | 写回 Write Back**
  需要时将结果写入目标寄存器

> 经典五级执行阶段模型，并非所有指令都需要进行数据访存和寄存器写回。

你可能会好奇，控制器自身是不是也在运行某段代码，来决定这些操作？

实际上，控制器可以由硬布线逻辑实现，也可以采用微程序控制等方式实现。它根据指令编码、时序和状态产生控制信号，驱动数据通路完成相应操作。

这些内容到了第五章，我们会深入到电路层面去讲。

## 六、指令与数据的本质区别

回到第一课的问题：同样的二进制内容，为什么既能当作数据，又能当作指令？

例如：

| 视角 / 数据类型 | 含义 / 内容 |
| :--- | :--- |
| **内存字节** | `31 C0` |
| **作为 x86 指令** | `XOR EAX, EAX` |
| **作为小端 16 位无符号整数** | 低字节：`31`，高字节：`C0` |

当 CPU 通过取指路径读取这些字节时，它按照指令编码规则进行译码。

当 CPU 根据数据读取指令读取这些字节时，它按照该指令要求的宽度和语义使用数据。

虽然读取的是同一个内存地址，但是 CPU 发起读取的原因不同，后续处理这些位的硬件逻辑也不同。

**位串本身不决定意义，使用位串的方式才决定意义。**

位串（Bit String）：由多个位组成的有序序列，不限定其语义。
