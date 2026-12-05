---
title: 授权链：Ed25519 信封和四个槽位
date: 2026-12-05T12:01:00+08:00
categories:
  - 逆向研究
tags:
  - RE
  - ghostwritten-by-AI
---

> 本文是逆向研究笔记的公开版，具体公钥、证书和地址已隐去，只保留结构和方法论。

## 第0节 授权是怎么设计的

游戏启动之后，要先向授权服务器证明"这台机器有资格玩"，服务器发一张租约（lease），客户端再拿租约去换 pak 解密密钥。

整条链是：

```text
许可根（Ed25519 公钥，写死在 .rdata）
  → keyset（根签名的公钥集，可轮换、可吊销）
    → 签名密钥
      → lease（签名密钥签的租约）
        → pakkey（租约换来的 pak 内容密钥）
```

更新通道是另一条独立的链：

```text
更新根
  → manifest（更新清单，带文件 sha256）
```

两条链的根公钥都静态写在游戏二进制里。这就是整个方案的支点。

## 第1节 四个槽位

补丁只需要改四个 `.rdata` 字符串槽：

| 槽位 | 大小 | 原厂值 |
| :--- | ---: | :--- |
| URL | 56 B | 一个 https 地址 |
| 证书 pin | 136 B | 64 个 hex 字符 |
| 许可根 | 48 B | 44 字符 base64url 公钥 |
| 更新根 | 48 B | 44 字符 base64url 公钥 |

四个槽全是定长的。替换值都比原厂短：URL 21 字符（原厂 26）、pin 64 字符（原厂 64）、许可根 44 字符（原厂 44）。**直接覆盖加零填充就行，不用动任何代码。**

## 第2节 证书 pin 是什么

那个 64 位 hex 很容易被当成授权 key，其实它是 **TLS 证书 pin**。

游戏的做法是：

1. `WinHttpQueryOption(WINHTTP_OPTION_SERVER_CERT_CONTEXT)` 拿到服务器证书。
2. 对证书的 DER 做 `BCryptHash`，算法句柄 `0x41`（`BCRYPT_SHA256_ALG_HANDLE`）。
3. 32 字节按 `%02x` 转成 64 字符小写 hex。
4. 和配置里的 `Fingerprint` 逐字节比较。
5. 发送前验一次，收到响应后再验一次。

所以 pin 是"服务器证书 DER 的 SHA-256"，不是公钥 pin，也不是授权 key。这个判断错了，后面全错。

客户端还关了系统 CA 校验（`SECURITY_FLAGS 0x3300`），完全靠自己 pin。这是很常见的自签证书做法。

## 第3节 端点藏在 LCG 混淆里

四个授权端点不是明文，是运行时解出来的。

解密函数的算法很朴素：

```text
state = state * 0x41C64E6D + 0x3039    // MSVC rand 的 LCG
plain = cipher ^ ((state >> 16) & 0xFFFF)
```

种子由调用点给出，每个端点一个种子。解出来是四个 `/api/v1/...` 路径。

同一条解密函数还解出了两个系统 DLL 名（动态 API 解析用），说明它是通用的字符串混淆，不是协议专用。

更新器的清单端点倒是明文。

## 第4节 设备身份

设备身份是 **ECDSA P-256** 的持久化密钥，密钥名固定。

存储位置的优先级：

```text
Microsoft Platform Crypto Provider   （TPM）
  ↓ 失败回退
Microsoft Software Key Storage Provider
```

签名用 `NCryptSignHash`。机器标识读注册表的 MachineGuid。

挑战应答的签名对象是一个固定键序的紧凑 JSON：

```text
{"account":…,"action":…,"client_nonce":…,"device":…,"nonce":…,"product":…}
```

六个键按字母序排列，对它做 SHA-256，再用设备私钥签名。

## 第5节 信封

所有签名响应用的是一种"信封"格式：

```json
{
  "version":   3,
  "key_id":    "签名者的 key id",
  "signed":    "base64url(负载 JSON 的 UTF-8 字节)",
  "signature": "base64url(Ed25519 签名，64 字节)"
}
```

两个细节很重要：

**签名对象是序列化后的原始字节。** 验签方必须对 base64url 解码后的内容逐字节验，**绝不能重新序列化之后再验**。因为签名和空白、缩进是绑定的。

**base64url 保留 `=` 填充。** `-`/`_` 替换 `+`/`/`，但填充不删。

## 第6节 游戏侧的错误码

逆向报告里整理了一大批错误串，这些串是理解协议状态机的钥匙：

```text
信封：ENVELOPE / SIG_BAD_ENVELOPE_JSON / SIG_MISSING / SIG_FIELDS
      SIG_UNKNOWN_KEY / UNKNOWN_SIGNING_KEY / BAD_SIGNATURE
      SIG_BASE64 / SIG_VERIFY_FAILED / SIG_NO_EMBEDDED_KEY / PAYLOAD

keyset：INVALID_KEYSET / KEYSET_ROLLBACK / NO_KEYSET

租约：INVALID_CHALLENGE / BAD_DEVICE_PROOF / PROOF_MISMATCH
      NO_STORED_LEASE / STORED_LEASE_OTHER_ACCOUNT / CLOCK_SET_BACK
      LEASE_EXPIRED / LEASE_CONTEXT / LEASE_FIELDS / LEASE_AUDIENCE / LEASE_NONCE

拒绝：NO_ACTIVE_ENTITLEMENT / ACCOUNT_UNAVAILABLE / DEVICE_NOT_BOUND
      DEVICE_BANNED / TRIAL_OVER / DENIAL_UNKNOWN

pak：the update server refused (<reason>/<detail>)
     no valid license for this PC (
     the update server sent no key
```

从这些串能反推出状态机的大致形状：challenge → 设备签名 → lease → 验签 → 缓存 → pakkey。`CLOCK_SET_BACK` 说明它防时钟回拨，`KEYSET_ROLLBACK` 说明它防序号回退。

## 第7节 磁盘上的 EXE 是干净的

这一节是个重要的判断。

一开始以为磁盘上的 EXE 已经被官方启动器改过了，需要反推原厂值。

查下来反了：**磁盘上的就是原厂未打补丁的构建。**

证据链：

- 全文件 SHA-256 正好是官方启动器校验的目标值。
- `.text` SHA-256 和 backport manifest 的 `baseGame.exe.TextSha256` 完全一致。
- PE 的 `TimeDateStamp`、`SizeOfImage` 也和 manifest 一致。

所以官方启动器用的是**运行时内存补丁**：`CreateProcessW(SUSPENDED)` 起子进程，然后在子进程里写内存。

这个判断的意义在于：我们拿到的原厂值不需要推测——磁盘上写的就是。

## 第8节 三个启动 flag

顺手把三个 flag 的行为也查清了：

**`-TestSteamCode=REHOSTLOCAL`** 是房间服的测试 Steam 凭证。游戏自己派生房间服的时候就会带这个 flag，房间服侧用白名单接受它。配合 `-nosteam` 就能在没有真实 Steam 会话的情况下进本地流程。

**`-RehostUseSettings`** 让房间服沿用并保存/恢复主玩家的用户设置。它不改变授权或网络端点，只影响设置管理和 `Engine.ini` 覆盖。

**`-NotInstalled`** 是 UE 引擎的标准开关，让 `FApp::IsInstalled()` 判定为"非安装构建"，跳过安装版的检查路径。不是这个游戏特有的。

## 第9节 收获

**先分清"补丁点"和"数据"。** 那个 64 位 hex 如果被当成授权 key，整个协议理解都会跑偏。它是证书 pin——判断依据是看代码怎么用它（`BCryptHash` 之后 memcmp）。

**磁盘干净是好事。** 原厂值就在磁盘上，不用反推。这个结论是靠 hash 和 manifest 交叉验证出来的，不是猜的。

**错误码是最便宜的协议文档。** 十几个 `SIG_*`、`LEASE_*` 错误串，把状态机的形状说得清清楚楚，比逐行读反汇编快得多。
