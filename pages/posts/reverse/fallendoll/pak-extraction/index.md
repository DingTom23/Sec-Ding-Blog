---
title: pak 解包：27GB 资产和一把内嵌的密钥
date: 2026-12-05T12:04:00+08:00
categories:
  - 逆向研究
tags:
  - RE
  - ghostwritten-by-AI
---

> 本文是逆向研究笔记的公开版，具体密钥值已隐去，只保留格式、数字和方法论。

## 第0节 先看 pak 长什么样

UE 游戏的资源都打包在 `.pak` 里。这个游戏有 30 个 pak，154,953 个文件，27.3GB。

pak 的格式是 **v12**，索引用 **AES-256-ECB** 加密。密钥不在游戏里现找——它就在配套的官方启动器资源里，名字叫 `Dollhouse.Content.PakKey`。

32 字节。这也是为什么自建服务器要发 pakkey——游戏拿到这个 key 才能解 pak。

## 第1节 只有 Zlib，没有条目加密

打开索引之后，几个好消息：

**压缩只有 Zlib。** footer 的方法表是 `['Zlib', None, None, None, None]`。打包配置里写着 Oodle / Kraken，但实际产物一个都没用。

**条目没有加密 flag。** 也就是说，索引解开之后，所有条目都是"压缩过的明文"。

**所以 27.3GB 资产可以纯 Python 完整解包。**

自研的解包器验证过，解出来的文件 SHA 和索引里记的对得上。

## 第2节 pak 的分工

30 个 pak 不是随便分的：

| pak | 内容 | 文件数 |
| :--- | :--- | ---: |
| Pak01 | 引擎内容 | 3,794 |
| **Pak02** | **配置 + Angelscript 脚本缓存** | **11** |
| Pak03 | 插件 | 138 |
| Pak04 | 杂项 | 2 |
| Pak05-07 | 游戏内容主件 | ~14k |
| Pak08-26 | 角色资产（12 角色 × 服装/动画/网格） | ~100k |
| Pak27-30 | 游戏内容（含 136 张数据表、语音、UI） | ~47k |

**Pak02 只有 11 个文件，但它是皇冠明珠。** 因为游戏逻辑全在里面。

## 第3节 Pak02 的四件套

```text
Binds.Cache                    6.3MB    反射绑定元数据，97% 明文
Binds.Cache.Headers            2.4MB    自动生成的 C++ 头文件文本，100% 明文
PrecompiledScript_Shipping.Cache 24.6MB 游戏逻辑的 Angelscript 字节码
PrecompiledScript_Shipping.Cache.sig 572B 签名
```

`Binds.Cache.Headers` 是全部类、属性、枚举的**权威 schema**。2.4MB 的纯文本头文件，等于把整个游戏的 API 文档送给你了。

`PrecompiledScript_Shipping.Cache` 是 24.6MB 的 ASCACHE 容器，带签名。签名的事后面单独讲。

## 第4节 资产全景

把 154,953 个文件过一遍，数字是这样的：

**12 个可玩角色**，**293 个服装套装**。多数套装带 `[open]` 变体和 `[diy]` 自定义染色变体。

**6,910 条语音**：Elizabeth 888、Juzi 885、Celia 825、Gala 780、Talon 758、Yanshi 709、ADA 690、Anya 646、Alet 420、Erika 304。

**34,322 个动画**：其中道具动画 2,089、怪物 6,611、男性动画 4,607。

**20 种怪物**，克苏鲁神话体系：DeepOne、Ghast、Hound、Skorpios、GreatRaceofYith、Ghoul、TchoTcho、FlyCreature、Shaggai、Sylph、guge、ElderThing、Lloigor、yeyan、Hippocamp、RevenantOfSaaitii、Migo、Shantak、StarVampire。

**地图**：NightClub、CircleRoom、Pool 三大房间，加 Title / Transition / DemoMap / CW，以及 0.9.1 backport mod 增补的 Dam（水坝）。

## 第5节 一个意外的发现：P91 明文包

`zz_P91_*.pak` 是 v7 格式的**明文未压缩** pak，内容是官方 0.9.1 的内容回植：

```text
Content    3,663 文件（含 17 张覆盖数据表）
Dam        3,052 文件（新地图）
Pool         374 文件
```

全部明文未加密。

这意味着它是**学习 uasset 格式的零门槛样本源**。uasset 的解析一直是 UE 逆向里比较烦的部分（版本多、结构复杂），有一个明文包可以对照，省很多事。

后来数据表解析的 schema 校准，就是拿它当对照组的。

## 第6节 收获

**密钥可能就在隔壁。** pakkey 不是在游戏二进制里找的，是在配套的启动器工具里。这种"配套工具里藏着密钥"的情况很常见——官方启动器、补丁工具、服务端程序，都值得翻一遍。

**压缩算法看实际产物，不看配置。** 打包配置写 Oodle，实际是 Zlib。如果按配置去准备 Oodle 解压，会白折腾。

**明文样本的价值被低估。** 那个 P91 明文 pak 只是 backport mod 的副产物，但它成了后面所有 uasset 解析的对照组。
