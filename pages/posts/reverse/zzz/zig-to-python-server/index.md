---
title: 从 Zig 上游到自己写的 Python 私服
date: 2026-12-05T11:10:00+08:00
categories:
  - 逆向研究
tags:
  - RE
  - ghostwritten-by-AI
---

> 本文是逆向研究笔记的公开版，具体 cmd 号和字段号已隐去，只保留结构和结论。

## 第0节 四个名字

这个项目的服务端一侧有四个名字：eldreda、remielle、zzserver、verchiel。第一次看很容易乱，因为它们不是四个并列的东西。

## 第1节 remielle 和 eldreda 是同一个东西

**remielle 是上游的 ZZZ 服务端模拟器（Zig 写的），eldreda 是它早期版本的名字。**

证据在 git 里：早期提交的 `build.zig` 里还是 `src/eldreda.zig`，exe 名也叫 `eldreda`。那个提交点是最后一个支持正式版的，tag 是 `prebuilt-f11e84b`。

之后的 dev 版本全是测试服的。

所以 `patches/eldreda-f11e84b-*.patch` 那几个补丁，打的就是 remielle 的旧名版本。

顺带说，客户端补丁的 releases 也有一条清晰的线：从正式服版本到测试服版本，**中间没有任何国服正式版的 tag**。也就是说社区那套东西从来没支持过国服正式版——这正是这个项目要自己做的原因。

## 第2节 补丁：README 说 5 个，磁盘上 8 个

对那个提交点做 `git archive` 解到独立目录，按序打补丁，用 Zig 0.17.0 构建。README 列了 5 个：

**init。** 未处理的 cmd 改成 info 日志，补正式版的初始化测试。

**native-role。** 大厅初始化的角色一致性测试。

**avatar-switch。** `Player.zig` 加一个运行期的 `hall_avatar_id`（默认 1581，不序列化），走 515 + 2717。

**area-map。** 修地图黑屏——8877 回 5290，cmd32 回地图数据响应。补丁注释里直接写了那个 `NullReferenceException` 的地址。另外补了三张地图模板。

**quest-injection。** 用 `quest_finish_ids.zig` 填 `finished_quest_id_list`，靠任务应用器的无条件写入解传送和章节门。

README 没列的还有三个：

**area-portal-c1a。** 3788 → 4918 的正确类型加 ACK。

**menu-unlock-formb。** 7702 只走 ack=0 的全局 handler，Form B 双发，f4 填 UnlockConfig。

**teleport。** 加传送配置模板的转换。

## 第3节 为什么最后不用 eldreda 了

remielle 升到 3.4.4 之后，**cmd 和字段号全版本漂**：

```text
GetMiscDataCsReq        7467  vs  6147
MiscData.unlock          f7   vs  f15
teleport                 f15  vs  f10
EnterSceneScNotify.scene f11  vs  f10
```

上游跟着测试服走，国服正式版的协议面它对不上。

所以 remielle 只剩**架构价值**：typed session、自动 notify 这套设计可以参考。proto 层必须整体替换。

## 第4节 zzserver

11-30 起，自建的 Python asyncio 服务端替役。

```text
12404  HTTP
20504  网关
12401  代理
selftest 47 → 58 全绿
```

为什么自己写？因为要接的是国服正式版的协议面，而上游的实现绑在测试服的 cmd 上。与其在一个漂移的上游上打补丁，不如按正式版的字段表重写——反正协议层需要的消息名只有几十个。

## 第5节 verchiel

verchiel 是 harp（社区写的客户端补丁）的正式版本地化 fork。

```text
分支    prod-3.4.0-cn
commit  361af01（父 c34c0f5）
产物    verchiel.dll 2,201,088 B / verchiel-bootstrap.exe 1,963,008 B
内嵌    127.0.0.1:12401
```

3.3 侧对应的补丁件是 thaumiel.dll。

## 第6节 Thaumiel 是什么

Thaumiel 不是一份 offsets 表，是**注入器 + 编译期 offsets 表**。

`bootstrap.zig` 的注入方式：

```text
CREATE_SUSPENDED 启动 ZenlessZoneZero.exe
  → NtAllocateVirtualMemory / NtWriteVirtualMemory 写入 "thaumiel.dll" 路径
  → NtCreateThreadEx 调 LoadLibraryA
  → NtResumeThread
```

`dynlib.zig` 在 `IsLoadMHYBase` 处用一个 **12 字节的 trampoline** 下 hook（`mov rax, imm64` / `push` / `ret`），替换三个函数：

- `SetLoginSettingByJson`
- `SDKDelegate.LoadFileDelegate::Invoke`
- `DeviceFPManager::GetDeviceFP`

然后写 `sdk_rsa_keys` 和 `crypto_str`，再用 `RSA::Create` + `FromXmlString` 换掉 server public key。

`offsets.zon` 是 12 项 RVA 的表，`@import` 进编译。

**两个目录的命名是反的：** `thaumiel-src` 较新（Zig 0.17.1、`bootstrap.zig`、offsets 是本地推导的正式版、`server_pc` 指 `127.0.0.1:12401`、`crypto_str` 写零以去掉上游的水印、多出一个 `initGameplayPatches`）；`thaumiel-upstream` 是较旧快照（Zig 0.16.0、`launcher.zig`、多一项 `RefreshGachaTimeIcon`、`server_pc` 指 `127.0.0.1:20100`、`crypto_str` 是 39 项混淆 u16 数组）。

## 第7节 已通和未通

**已通：**

- 登录、进六分街。
- 切角色（515 外观 + 2717 ACK，`control_avatar` 2011）。
- M 地图（8877 → 5290 修复后完整渲染）。
- 传送（任务数据注入 163 个 id）。
- N 面板（playtest 轮 4 全卡片渲染——这一条只有用户口述和截图，没做探针独立复核）。

**未通：**

- 序章教程和任务 UI（playtest 轮 4 到 9 全阴性）。
- NPC（场景数据零发保底，客户端能跑，但 NPC 不出现）。
- 2805 / 2221 / 3032 未实现。
- StartTraining / EndBattle / Hadal 走 fallback。

3.4 侧的升版交付（配置、模板、handler 接线）做完了，但**联机没验证**——那是当前的总开关。

## 第8节 收获

**上游跟着测试服走，正式版得自己做。** 这不是社区做得不好，是它们的版本线根本不含正式版。所以这个项目从第一天起就注定要自己出 offsets、自己接协议。

**补丁的数量会撒谎。** README 说 5 个，磁盘上 8 个。多出来的三个是后来追加的、没回头改 README 的。要以磁盘为准。

**架构可以借，协议必须重写。** remielle 的 typed session 和自动 notify 是好设计，但 cmd 号漂了就是漂了。借架构，不借协议——这是最后走到"自己写一个 Python 服务端"的原因。
