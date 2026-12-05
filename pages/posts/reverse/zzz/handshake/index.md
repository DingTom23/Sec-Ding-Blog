---
title: 握手：MT19937-64 和每字段一个 XOR key
date: 2026-12-05T11:08:30+08:00
categories:
  - 逆向研究
tags:
  - RE
  - ghostwritten-by-AI
---

> 本文是逆向研究笔记的公开版，具体的 cmd 号、字段号和 key 值已隐去，只保留结构和方法论。

## 第0节 从 dispatch 到 TCP

客户端启动之后，要连上服务器。整个过程分四步：

```text
/query_dispatch   版本门：tag 严格比对，不符回错误码
/query_gateway    RSA 加密的配置
SDK 登录          正式版也走统一的 SDK 接口
TCP 网关          真正的游戏协议从这里开始
```

第一关就是版本门。那个接口会严格比对版本 tag，对不上直接拒绝。这一关过了，才有后面。

第二关的参数是一串版本、语言、渠道、平台、seed、token 之类的字段，返回的配置是 RSA 加密的。

## 第1节 帧格式

TCP 网关的帧长这样：

```text
01 23 45 67 | cmdid u16be | head_len u16be | body_len u32be | head | body | 89 ab cd ef
```

头尾各四个字节的 magic。`PacketHead` 里两个字段最关键：`packet_id` 和 `ack_packet_id`。

记住 `ack_packet_id`，后面讲入站派发的时候它是核心。

## 第2节 cmdid 是怎么来的：exe 里没有派发表

要给 2578 个 cmdid 找到对应的消息类型，第一反应是去 exe 里找派发表——一个 `switch(cmdid)` 或者一张跳转表。

**没有。** 扫了 `.rdata`、`.data`、`.text` 的全相位，找那个代表某个消息的数值，只命中 Il2CppType 记录里的 typeDef 序号和泛型序号。`mov ecx, imm; call` 这种"取一个索引查表"的站点，全是泛型实例化。

cmd 空间的权威定义在 **metadata 的枚举段**。

最后靠两个扫描器：

- 扫 `mov ax, imm16; ret` 这种"返回常量"的 getter，得到 **2578 个 cmdid → typedef** 的映射。
- 扫 `mov dx, cmdid; call 注册函数` 这种注册点，得到 **577 个响应注册**。

顺便说，另一条路 `typeArray[cmdid]` 被彻底证伪了。那篇证伪记录在 `archive/typearray-dispatch.md`：91% 的槽是 BCL 泛型壳；反例有指向 `IPointerMoveHandler` 的、指向 UI 对话框的；零富集（真实 cmdid 里 70.0% 落在某类槽，随机槽是 71.7%）。当年那个"6539 是铁证"在 rid 勘误之后也塌了。

## 第3节 xor key：每个字段一个编译期立即数

数值字段在 wire 上是 `明文 ^ key`。这个 key 的性质是：

- **per-(message, field) 独立**：每个消息的每个字段有自己的 key。
- **编译期立即数**：直接嵌在 `MergeFrom` / `WriteTo` 的方法体里，u15 的范围。
- **string / bytes 不 xor**：只有数值字段参与。
- **读写对称**：解和加用同一个 key。

提取器是 `tools/idaxor/fsm_extract.py` 和 `writeto_extract.py`，用有限状态机做符号模拟。v2 版本覆盖 4,931 个 caller、7,778 个字段动作。

拿登录请求当例子：它的十个数值字段各有一个 key，范围从个位数到五位数不等。

## 第4节 会话向量：MT19937-64

包体用 4096 字节的流密码加密。向量分两个阶段：

**握手之前**，用一个跨 build 固定的初始向量。

**握手之后**，换成 `MT19937-64(seed)` 的前 512 个 u64，**大端**输出。seed 的派生是：

```text
seed = client_rand_key ⊕ server_rand_key    （两个都是小端）
```

生成入口读一个对象里的 seed，写进静态槽。另有一个常量种子，它和配置文件里的初始向量不一样（18/4096 相同）。

小端大端这个地方很容易搞错：两个 rand key 是小端读出来的，异或之后喂给 MT19937-64，输出的 512 个 u64 按大端取。

## 第5节 4474：一个没解开的令牌

cmd 4474 是个特例。静态上能证明它走 MT 生成链：`typeArray[4474]` 是 `EqualityComparer`1`（所以 4474 **不是** typeIndex），它出现在一个 cmd 白名单里。

但拿一个 32 字节的样本去试全部候选——初始向量全偏移、MT 的 BE/LE/bswap/嵌套、常量种子、SHA256/HMAC 24 组——**0/32 命中**。

所以判定是：**不透明令牌**。"第三种密钥派生"这个假说没有证实。

卡点也很明确：网络层全是接口/虚派发，keygen 和白名单有 0 个静态 call 站点。静态到头了。

## 第6节 入站派发：三层模型

收包之后的派发，做的事情非常朴素：

```text
Dictionary<u16 cmd, 容器> 查表
不读 ack_packet_id
未注册的 cmd 静默丢弃
```

容器有两个委托，按包接口方法的返回值（也就是 ACK）选：ack ≠ 0 走第二个，第二个是空的就丢。

但这只是中间那一层。完整的是三层：

**第一层，per-request 完成层。** 按**请求序号 / ACK** 匹配。这一层和 cmd 无关——它只管"这个响应是我哪个请求的应答"。

**第二层，全局 cmd 字典。** 就是上面那个。

**第三层，session per-cmd tracker。**

这个三层模型有一个很实用的推论：**服务端只需要回已注册的响应，并且带上正确的 ACK。** 不需要实现全部 2578 个 cmd。

## 第7节 两处没裁决的矛盾

最后照实说两处笔记之间打架的：

**登录响应是哪一个 cmdid？** 一份笔记说是 A（flood 二分实证）；另一份说是 B（parser 字段和某个参考实现吻合），A 是独立类型。

**4474 到底是什么？** 一份说是会话恢复（32 字节令牌）；另一份说是 `GetServerTimestampCsReq` → 8945。

这两处都别当定论用。

## 第8节 收获

协议这块最反直觉的一条：**exe 里没有 cmdid 派发表。**

一开始花了很久找 `switch(cmdid)`，因为"每个协议栈都有一个"是常识。但这个 build 把 cmd 空间定义在 metadata 的枚举段里，运行时的派发是一个 `Dictionary<u16, 容器>`。所以要拿到映射，得反过来——去找"返回常量 cmdid 的 getter"和"注册响应的地方"。

第二条：**per-field 的 xor key 嵌在方法体里。** 这意味着 key 不是一张表，是几千个分散的立即数。想批量提取，得对每个 `MergeFrom` / `WriteTo` 做符号模拟。工程量大，但完全可行——4,931 个 caller、7,778 个字段动作就是这么做出来的。

第三条：**响应配对看 ACK，不看 cmdid。** 这个是三层派发模型里最实用的一条，也是写私服时最少走弯路的地方。
