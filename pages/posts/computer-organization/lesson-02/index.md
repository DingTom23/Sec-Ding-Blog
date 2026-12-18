---
date: 2026-12-02T21:10:35+08:00
title: 第 02 课｜程序语言、系统层次与 ISA
categories:
  - 计算机组成原理
tags:
  - 计算机组成原理
---

这一课非常重要，尤其是之前提到的软硬件抽象层次容易混淆的问题。我们需要搞明白：软件究竟通过什么方式控制硬件？

## 一、系统软件与应用软件

| 分类 | 职责 | 例子 |
| :--- | :--- | :--- |
| 系统软件 | 管理资源、提供基础运行环境及开发支持 | Linux、Windows、GCC |
| 应用软件 | 完成具体的用户任务 | 游戏、浏览器、微信 |

**注意，操作系统只是系统软件的一种，编译器、汇编器等也属于系统软件。**

软硬件逻辑功能的等价性
同一种逻辑功能，既可以通过软件实现，也可以通过硬件实现。

例如整数乘法：
- 软件实现：通过多次移位和加法完成乘法。
- 硬件实现：通过专门设计的乘法电路完成乘法。

两者可以得到相同的计算结果，但执行速度、设计成本和灵活性可能不同。

你可以理解为，功能相同，不代表实现相同。

高级语言（High-level Language）
```c
int a = 3 + 5;
```

汇编语言（Assembly Language）
```asm
MOV EAX, 3
ADD EAX, 5
```

机器语言（Machine Language）

```
B8 03 00 00 00
83 C0 05
```

## 三、指令集体系结构（ISA）

ISA：Instruction Set Architecture。

指令集体系结构是软件与处理器硬件之间的接口规范。

假如你现在要设计一款 CPU，你首先得规定：
- 支持哪些机器指令？
- 每条指令如何编码？
- 有哪些软件可见的寄存器？
- 支持哪些数据类型和寻址方式？
- 怎样处理异常、中断和特权操作？

这些规定共同构成 ISA。

例如 x86-64、ARM64、RISC-V 都是不同的指令集体系结构。

但你只规定了 CPU 应该能够做什么，还没有规定它内部究竟怎么实现。

这就引出了下一个概念。

## 四、ISA 与微体系结构的区别

微体系结构（Microarchitecture）指的是处理器内部实现 ISA 的具体组织方式。

```Mermaid
graph TD
    A["<b>同一个机器程序</b><br>ADD EAX, EBX"]
    B["<b>x86 指令集体系结构</b><br>规定指令的语义、编码和执行结果"]
    
    subgraph 具体实现
        direction LR
        C["<b>Intel CPU</b><br>自己的微体系结构<br><hr>流水线设计 A<br>缓存设计 A<br>执行单元设计 A"]
        D["<b>AMD CPU</b><br>自己的微体系结构<br><hr>流水线设计 B<br>缓存设计 B<br>执行单元设计 B"]
    end

    A --> B
    B --> C
    B --> D

    %% 简单的颜色填充，不支持的话会自动忽略
    style A fill:#1e1e1e,stroke:#444,color:#fff
    style B fill:#1e2c3a,stroke:#3b6a94,color:#fff
    style C fill:#1e1e1e,stroke:#444,color:#fff
    style D fill:#1e1e1e,stroke:#444,color:#fff
```

这实际上就是在软件工程中非常熟悉的接口与实现分离。

```go
type CPU interface {
    Add(a, b uint32) uint32
}
```

就是这样的，哈哈哈
ISA 类似于接口规范，微体系结构类似于这个接口的具体实现。
当然，真实 ISA 还需要规定机器编码、寄存器状态、异常行为等，远比一个 Go 接口复杂。

#### 考试重点：哪些属于 ISA？

| 内容 | 属于 ISA |
| :--- | :---: |
| 指令格式 | 是 |
| 指令功能 | 是 |
| 寻址方式 | 是 |
| 通用寄存器数量 | 是 |
| 软件可见的数据类型 | 是 |
| Cache 容量 | 否 |
| 流水线级数 | 否 |
| ALU 内部电路设计 | 否 |
| 内部微指令组织 | 否 |

王道教材通常采用下面的五层模型。

```Mermaid
graph TD
    M4["**[M4] 高级语言机器**<br>C、C++ 等高级语言"]
    M3["**[M3] 汇编语言机器**<br>汇编指令、助记符"]
    M2["**[M2] 操作系统机器**<br>进程、文件、系统调用等抽象"]
    M1["**[M1] 传统机器语言机器**<br>ISA、机器指令"]
    M0["**[M0] 微程序机器**<br>微操作、控制与硬件实现"]

    M4 --> M3
    M3 --> M2
    M2 --> M1
    M1 --> M0

    %% 为了贴近原图，给下两层加个深蓝色底（如果编辑器不支持会自动忽略）
    style M4 fill:#1e1e1e,stroke:#444,color:#fff
    style M3 fill:#1e1e1e,stroke:#444,color:#fff
    style M2 fill:#1e1e1e,stroke:#444,color:#fff
    style M1 fill:#1e2a3a,stroke:#3b6a94,color:#fff
    style M0 fill:#1e2a3a,stroke:#3b6a94,color:#fff
```

当然这是这是教材的概念层次模型，不代表每条指令都必须依次经过五层，也不意味着所有 CPU 都必须使用微程序控制。（G言G语？）

## 五、计算机系统的层次结构

一个非常关键的问题：操作系统参与每条指令的执行吗？

**不参与！**

假设一个进程正在执行：


```asm
ADD EAX, EBX
MOV ECX, EAX
SUB ECX, 1
```

正常情况下，这些用户态机器指令由 CPU 直接执行，并不需要操作系统逐条解释和批准。

而如果程序执行系统调用指令，或者发生缺页异常、时钟中断等事件，CPU 才会按照相应机制进入内核处理流程。

```Mermaid
graph TD
    A["应用程序的机器指令"]
    
    A -->|普通指令| B["CPU 直接执行<br>用户态"]
    A -->|系统调用指令| C["CPU 切换到内核态<br>进入内核入口"]
    
    C --> D["执行内核机器指令"]
    
    D -.->|正常返回| B
    
    %% 样式美化，适配深色主题
    classDef default fill:#2d2d2d,stroke:#666,color:#fff;
    classDef userMode fill:#1e2e1e,stroke:#4a8b4a,color:#fff;
    classDef kernelMode fill:#1e2430,stroke:#4a7bb8,color:#fff;
    
    class B userMode;
    class C,D kernelMode;
```


所以，操作系统本身也只是由 CPU 执行的程序，只不过它具有更高的权限，并借助硬件提供的机制管理整个系统。

CPU 并不是操作系统的下属程序，操作系统才是运行在 CPU 上的程序。

这个关系一定要在脑子里建立起来。

## 六、什么叫透明性（Transparency）？

某种底层机制对上层透明，指的是上层可以正常使用相关功能，而无须直接管理其内部实现。

哈哈哈可不是直接把复杂度穿透过去了！

```c
int a = 10;
int b = 20;
int c = a + b;
```

作为 C 程序员，你不需要直接管理：
- ALU 内部的逻辑门。
- CPU 流水线如何调度。
- Cache 如何装入和替换数据。

这些内部机制通常对应用程序员透明。

当然，哈哈哈，肯定还是有办法可以观察的，要不然可完蛋了
