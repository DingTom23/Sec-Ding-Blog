---
title: 工具链：不靠 IDA 的提取器们
date: 2026-12-05T11:14:00+08:00
categories:
  - 逆向研究
tags:
  - RE
  - ghostwritten-by-AI
---

> 本文是逆向研究笔记的公开版，具体路径已隐去，只保留工具用法和方法论。

## 第0节 一条纪律

这个项目的工具链有一条贯穿始终的纪律：**批量处理必须走 headless 副本，不能走 GUI 的 MCP 桥。**

原因是 GUI 的 MCP 桥大批量会失联——IDA 在长时间高负载下会崩，桥一断，当前这一轮的分析就全丢了。所以所有"扫全段""批量反编译"都写成脚本，跑在 idb 副本上。

## 第1节 protodump：从字符串堆到 message-catalog

proto 提取是一条四步流水线：

```text
strdec.py             metadata 字符串堆解密库（430 条已知明文验证）
  → extract_proto.py  typeDef → methods → methodPointers，产 messages.jsonl
  → join_mergefrom.py mergefrom 的 VA 归属
  → build_message_catalog.py  三件产物合成 message-catalog.json
```

最后一步的产物带 confidence 分级：`verified` / `direct` / `generic` / `unresolved`。

配套的辅助脚本有一堆：`decode_hdr`、`extract_hdr_ops`、`scan_strheap_anchor`、`scan_types_table`、`dump_typedef_names`、`export_type_methods`、`map_field_refs`、`search_method_names`、`fetch_os_meta`、`dump_param_types`。

这些脚本的共同点是**每个只干一件事，输入输出都是文件**。所以哪一步错了很好定位——看中间产物就行。

## 第2节 marshal-emu：纯 capstone 的微模拟器

这是现役的正解，也是我觉得最漂亮的一个工具。

它不依赖 IDA。`emu.py` 是一个纯 capstone 的微 x86-64 模拟器：把要分析的那段代码（比如某个 `MergeFrom` 的字段读取逻辑）喂进去，模拟执行，提取出每个字段的 tag、类型、偏移、xor key。

为什么能不用 IDA？因为这些函数的行为很规整——读固定偏移、异或一个立即数、写出去。模拟执行比反编译更直接，而且**可以并行**。

结果：

```text
652 / 652 提取成功
xor 172 / 172 独立验证
```

配套的 `scan_va_attr.py` 用 numpy 做全段 e8 扫描，配合全局方法表的二分查找。`full_extract_par.py` / `regress_par.py` 是 10 worker 的并行版。

它的 README 里列了 7 条踩坑纪律——都是"模拟器和真实执行不一样"的地方。

## 第3节 idaxor：IDA 时代的持久 worker

marshal-emu 之前，提取器是跑在 IDA 里的。做法是：

```text
idat.exe -A -S"idasrv.py" <idb>     起一个持久的 headless worker，监听本地 TCP
idaclient.py <codefile.py>          把要跑的代码发过去
```

这样避免每次都重新加载 idb（一个 idb 7 到 15GB，加载要 5 到 8 分钟）。

`gafile.py` 是个小工具：离线读 PE 的 VA ↔ 文件偏移，不开 IDA 就能读字节。

## 第4节 matching：OS 和 CN 的归一化匹配

`pmatch.py` 做的是 PE 函数字节模式匹配。关键是**归一化**：把 RIP 相对寻址、rel32 调用目标、映像内的立即数都掩掉，只保留语义立即数。

为什么？OS 和 CN 同版本的 `GameAssembly.dll` 约 45% 字节相同，但 il2cpp 的 metadata-usage 立即数会跨端漂移。不掩掉这些，匹配率会很低。

配套的 `match_offsets` / `match_datarefs` / `match_fingerprints` / `match_v3` 各管一类。

`verify_zon_cn340.py` 用 3.3 的冻结本做模板，独立验证 3.4 的 offsets——`funcs` / `refs` / `rsa` / `all` 四个模式。

## 第5节 gateway：握手探针和转发抓包

`gate_probe.py` 是一个自终结的 TCP 网关（默认 20502）：它自己完成登录握手、MT19937-64 向量派生，然后逐 cmd 打 hex 明文。设 `GATE_KNOWN_ONLY=1` 就只回放已确认的响应。

`gate_sniff.py` 是转发抓包，`http_logger.py` 是反向代理（12401 → 12402），`make_qgw_forge.py` 伪造 `query_gateway` 的 RSA 加密签名响应。

这套东西是"不用真的起服务端就能验协议"的手段。

## 第6节 环境操作手册

几条反复用到的操作要点：

**HTTP 代理必须跑。** `http_logger.py 12401 12404`，不跑游戏会报"获取服务器列表失败"。

**重启之前用 netstat 验证端口清空。** 有一次 3 个残留实例叠加监听 20502，`pkill -f` 在 Windows 上无效，加上 `SO_REUSEADDR`，表现是"端口明明在用但连不上"。

**游戏启动用 bootstrap。** 弹框由用户点；杀游戏要提权；双实例互斥会双双崩溃。

**headless idat 的用法：**

```text
单函数：  cp <idb副本> <工作副本>
         cd <目录> && idat.exe -A -S"<脚本> <地址>" <工作副本>

批量：    idat.exe -A -S"<脚本> <参数...>" <副本>
```

副本 7.6GB，幂等可续跑，每个实例吃 4 到 7GB，**不要并行多实例**。初始加载 5 到 8 分钟没输出是正常的。

**重构代码之后换 idb 文件名**——idat 会在同目录建锁，并行会冲突。

## 第7节 scratch 纪律：REUSABLE 和 LOCAL_ONLY

`scratch/` 是工作区，25GB。纪律靠每个脚本首行的一个标记：

```python
# REUSABLE      参数化、默认读冻结备份、可跨机复跑
# LOCAL_ONLY    路径写死、一次性过程稿，结论已进 notes
```

路径解析统一走 `paths.py`（优先级：argv > 环境变量 > 冻结备份）。`mark_local_only.py` 辅助打标。

三条 REUSABLE 管线：nsdec 的 `census5.py` → `revalidate.py` → `emit2.py`（产 99,378 行壳清单）；`maptables/mhy1_extract.py`；`tools/protodump/strdec.py`。

不入库的东西：idb 副本、解压产物（可再生）、外部参考 clone、metadata 原件、pydeps。

## 第8节 收获

**模拟执行是被低估的手段。** marshal-emu 用 capstone 模拟几百个 `MergeFrom`，比在 IDA 里一个个看快得多，而且能并行。前提是目标函数的行为足够规整——这一点值得先验证再投入。

**工具要能离线跑。** `gafile.py` 那种"不开 IDA 就能读字节"的小工具，让很多脚本不用依赖 IDA 进程。

**"一次性脚本"也要打标。** `# LOCAL_ONLY` 那个标记解决的是"三个月后看到一堆脚本，不知道哪个能重跑"的问题。
