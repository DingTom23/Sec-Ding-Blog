---
title: Cairn：给自己写的研究账本
date: 2026-12-05T11:13:30+08:00
categories:
  - 逆向研究
tags:
  - RE
  - ghostwritten-by-AI
---

> 本文是逆向研究笔记的公开版，不含目标相关信息。

## 第0节 为什么需要它

逆向研究有一个别的领域不太有的麻烦：**判断会过期**。

"这个偏移是 X"——三个月后版本更新了，这句话变成错的，但引用它的下游可能还在当事实用。"这个假说被证伪了"——如果没记下来，下一个人会重新假设一遍，再花半天重新杀死它。

而且这个项目是多会话、多 agent 协作的。交接的时候，光说"我搞定了 X"是不够的——对方需要知道：凭什么这么说、证据在哪、哪些路走不通。

Cairn 就是为这个写的：一个本机的研究日志工具（Python 3.10+，CLI + stdio MCP + 本地 WebUI），用同一个 Issue ID 在本地 agent 会话之间交接逆向研究。

## 第1节 核心概念

**issue** 是一条研究线，有四个状态：open / active / paused / closed。paused 必须带原因和恢复条件，closed 必须带结论或者关系（重复、取代、阻塞）。

每次 `record` 往 `research/<ID>/` 追加一个 Markdown（JSON front-matter 加正文），返回一个 `ISSUE@版本`。

**snapshot** 是某个版本的记录引用加 SHA-256。用 `brief --since` / `--at` 可以回看当时的视图。

**evidence pin** 是证据定位器。生成形如 `@来源/路径#L12-L14 (excerpt-sha256=…)` 的定位器，写入的时候把原文摘录复制进记录。复核状态有四种：

```text
verified               行和摘录都对
verified_excerpt       摘录对（行号可能漂了）
source_anchor_changed  源文件变了
legacy_unchecked       旧格式，没法查
```

**judgment / counterexample / mapping** 是三种记录：判断、反例、对象映射。三者都必须带 `target`（哪个样本/哪个构建）和已 pin 的 evidence。

**关系字段**：duplicate_of、superseded_by、blocked_by、unblock、clear_relation。`refs` 登记上游的 `ISSUE@版本`，`find --downstream` 可以反查谁依赖这个判断。

还有几个价值字段：hypothesis_value、expected_value、finding_value、info_gain，以及 `decision`——"哪种结果会改变什么决定"。

## 第2节 expect：乐观并发

所有写回必须带 `expect=ISSUE@版本`。

这是乐观并发控制：写入的时候声明"我以为现在是第 N 版"，如果实际不是，工具拒绝写入，提示重读 brief。

为什么要这样？因为多个 agent 可能同时操作同一个 issue。没有版本检查，后写的会静默覆盖先写的。

## 第3节 证据要钉行号和摘录

证据纪律是被自己的使用逼出来的。

**旧格式的整文件 sha256 定位器会被笔记演进打穿。** 笔记是活的，改一个错字，整文件的 hash 就变了，所有引用它的定位器全部失效。所以后来升级成 excerpt 格式：钉行号，同时把摘录复制进记录。摘录在，行号漂了也能对。

**`sources.json` 改成支持 glob。** 这是 F-07 那张反馈单之后改的——之前白名单只支持具体文件，笔记一多就维护不过来。

**证据瑕疵不升格为工具失败。** F-05 之后，`--check-evidence` 只在输出里标注，`--strict` 才非零退出。因为证据瑕疵是常态（笔记会改），不该让整个流程红掉。

## 第4节 资产引用纪律

有 `assets.json` 的项目，开单必须交 `asset_query` + `assets`，或者交 `no_asset_reason`（说明为什么没选用）。

汇报的时候用 `asset_usage`，逐项交代 used / skipped 加原因。

交单（`done`）的时候会检查同一个 `prompt_ref` 的必需资产回执，**漏填直接拒**。

这条纪律解决的是"任务派下去，对方没用指定的资产，自己另搞了一套"的问题。

## 第5节 派单和交单

流程是：

```text
preview → save（带 expect）→ mark-prompt ready → dispatched（登记 recipient）
       → record --prompt-ref … --dispatch-event started/done
```

target/build 变化或者资产撤出，会把派单标成 stale。

## 第6节 工具也会被自己用出问题：8 条 F- 单

Cairn 自己也有一批 issue，前缀是 F（feedback）。八条里七条已关：

**F-01**：外部笔记命中需要能直接固定证据版本 → 加了 `find --source --pin`。

**F-02**：F 盘（exFAT）上的 record 在 `os.link` 发布时失败 → 捕获并提示切换目录。

**F-03**：区分 issue 新建、追加和改名 → `--create` / `--rename` 加强制 expect。

**F-04**：关系字段没有清除通路，误打标之后污染不可修复 → 加 `clear_relation` 和环防护。

**F-05**：check-evidence 的退出码把证据瑕疵升格成工具失败 → 只标注，strict 才非零。

**F-06**：快照机制没有仪式化的触发点，实测零使用率 → 自动命名加阈值提示。观察期一周。

**F-07**：sources.json 白名单不支持 glob → 支持 glob 加 exclude。顺带发现 8 条旧格式定位器 hash 不匹配。

**F-08**：brief 没有截断策略，长线 issue 版面膨胀 → 折叠提示。

这八条里有一条印象最深：**F-06，实测零使用率**。做了一个功能，自己从来不用——说明触发点设计得不对，不是功能不对。

验收由"协调侧"独立做，标 confirmed / partial / rejected。

## 第7节 38 个 issue 的全景

这个项目在 Cairn 里有 38 个 issue，按前缀分四组。

**主项目线**（11 个）：服务端接班、N 菜单黑屏、保护节 VM 边界、IFix 样本可用性、蓝屏归因、协议提取、探针框架、wire 密钥验证……其中 4 个已关，2 个 paused。

**保护节 / metadata 线**（15 个）：VM 指令格式、census 盲区、token 置换、参数表分段、3.4 迁移验证……3.4 换代当天批量追加了"状态整理"记录，把绑 3.3 二进制的 6 个单转成 paused。

**资源和服务端运行线**（4 个）：资源索引键、playtest 循环、客户端补丁验收。

**工具反馈**（8 个）。

资产台账 `assets.json` 有 28 条，全部 `@1`，类型包括脚本工具、只读冻结树（3.3 冻结客户端 91GB、3.4 参考树 6.2GB）、解析产物、机制笔记、IDA 数据库、注入器源码。

## 第8节 收获

**判断要带证据，证据要能复核。** 这是 Cairn 的全部设计意图。`@来源/路径#L12-L14 (excerpt-sha256=…)` 那一行字，把"我看到的是这个"变成了可以机器复核的东西。

**状态迁移要有仪式。** 换代那天把绑 3.3 的单批量转 paused，是为了让"这个结论现在还成立吗"这个问题有明确答案。

**工具要为自己的误用留通路。** F-04（关系字段没有清除通路）是个典型：打错一个标之后没法撤销，这种工具用着用着就不敢用了。

**自己做的工具也会被自己用出问题。** 八条 F- 单就是证据。工具不是一次做对的，是用出来的。
