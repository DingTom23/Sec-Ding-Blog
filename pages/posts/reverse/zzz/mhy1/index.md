---
title: 拆开 mhy1：Oodle、AES-ECB 和一张 41,284 行的索引
date: 2026-12-05T11:14:30+08:00
categories:
  - 逆向研究
tags:
  - RE
  - ghostwritten-by-AI
---

> 本文是逆向研究笔记的公开版，具体密钥和 URL 已隐去，只保留格式、数字和方法论。

## 第0节 资产在哪

这个游戏的资源不在散装文件里，全在 `StreamingAssets/Blocks/` 下的 `.blk` 里。文件名的数字是 32 位 hash，看不出内容。

格式叫 `mhy1`。解开它之后，才能拿到配置表、地图模板、资源索引——这些东西对私服和逆向都有用。

## 第1节 mhy1 的格式

```text
'mhy1' 魔数
u32  cbi_size
scrambled blocks-info
压缩块
```

有个反直觉的地方：**一个 `.blk` 文件里可以含多个首尾相接的容器。** 某个文件里有 **169 个**。

这一点一开始让人误判过——以为解析失败（读出来的东西不对），其实是读到下一个容器了。

## 第2节 三道解混淆

blocks-info 是混淆过的，解开要走三道：

**第一道：3 轮 GF(2^8) 的 SBox / 位移。**

**第二道：AES-128-ECB。** 用 `in[0:16]` 当 key，加密 `in[20:36]`。

**第三道：`in[0:4] ^= in[20:24]`，然后一个魔改 RC4。**

## 第3节 RC4 的方向陷阱

魔改 RC4 的加减方向是反的：**解密方向 op1 = 减，op2 = 加。**

这个坑很阴：如果方向搞错，`mhynewec` 的校验**仍然会过**，但后面的数据全错。也就是说你不会立刻知道错了，只会在下游看到一堆解析失败的容器。

## 第4节 压缩是 Oodle，不是 LZ4

解开之后的块是压缩的。压缩格式是 **Oodle**，按首字节区分：

```text
0x8C / 0xCC   Oodle
0x06         Kraken
0x0A         Mermaid
```

社区里不少工具默认按 LZ4 解，这里会失败。

## 第5节 解密闭环的验证

怎么知道解对了？看能不能读出有意义的节点名。

```text
10,496 个 blk 全部头解析成功
读出 1,067,325 个 CAB 节点名
```

一百多万个节点名，个个合法——这没法造假。

## 第6节 索引

索引本身也是一个 blk。

**Data 侧**，Unity 类型 `NapAssetBundleIndexAsset`，`m_Name` 是 "Data"，1,448,032 字节：

```text
41,284 个 asset    { u32 bundleIndex, i64 pathHash }
21,645 个 bundle   每条 44 字节
24 个 block
```

**res 侧**：565,107 / 778,871 / 10,470。

两个寻址用的 hash：

```text
资源 id   = xxh64(seed=0, 小写表名)
pathHash  = xxh64(小写 "Assets/NapResources/FileCfg/<id>.bytes")
```

## 第7节 地图三表

地图相关的三张表在同一个 bundle 里：blk 偏移 316268，长 8,936,509 字节，1,838 个 TextAsset。

格式是 FlatBuffer：root 的 field0 是 `data: [Row]`，每行的 field0 是 id。

| 表 | 行数 |
| :--- | ---: |
| `UrbanAreaMapTemplateTb` | 31 |
| `UrbanAreaMapGroupTemplateTb` | 14 |
| `BigScenePortalTemplateTb` | 179 |

`BigScenePortal` 的 `area_id` 是 **field8**，40 个唯一值。field5 那个 6 位的大场景号不是 area_id——这个一开始搞错过。

**3.3 是旧版参考实现的严格子集**，只有删除，没有新增。

还有一个和 bug 相关的发现：同 bundle 的 `AvatarBattleTemplateTb` 有 211 行，**不含 1601，含 2011 / 2021**。这解释了大厅空引用的根因——1601 是 beta 3.4.x 才有的资源，正式版 3.3.0 里没有，所以填 1601 一定崩。

## 第8节 CDN

```text
CN   autopatchcn.juequling.com
OS   autopatchos.zenlesszonezero.com
```

`*_version` 清单是纯 JSON。**`md5` 字段其实是 xxHash64(seed=0) 的十进制**，不是 MD5——这个命名坑了不少人。

URL 必须追加 `StandaloneWindows64/cn/`。非 patch 文件走 `base_revision` 内容所指的基础目录，`isPatch=true` 的只在最新目录。

实测一个 revision：

```text
data_version     6,652 B
res_version      3,219,449 B   （12,413 文件 / 74.91 GB）
audio_version    75,183 B      （243 文件 / 9.29 GB）
base_revision    19 B
silence_version  343 B
```

清单里**不含 exe / dll / GameAssembly**，那些走安装包通道。测试服的域全站 403（`no url arg auth_key`），没有公共入口。

## 第9节 收获

**格式校验通过不代表解对了。** 魔改 RC4 的方向搞错，`mhynewec` 的校验照样过。真正的验证是读出一百多万个合法节点名——这种"下游能不能用"的判据比"校验过没过"可靠。

**容器边界要自己判断。** 一个 blk 里 169 个容器首尾相接，读到边界不知道，就会把下一个容器的头当数据。

**hash 家族要认准。** `xxh64(seed=0)` 在这个项目里出现了三次：资源 id、pathHash、清单里的"md5"字段。认准了，很多"找不到"就变成"算一下"。blk 文件名那个 32 位 hash 是另一回事——那个至今没破。
