# 从 Sec-Notes 同步博客文章

Sec-Notes 保持自己的 Git 提交流程。Blog 里的同步命令读取旁边 Sec-Notes 仓库的 HEAD 提交。工作区里的草稿和未提交配图等到下一次 Notes 提交才会进入预览。

## 日常用法

在 Sec-Ding-Blog 运行：

    pnpm sync:notes
    pnpm sync:notes --apply
    pnpm build

第一条只列出新增、更新、缺少来源和冲突。第二条将本轮准备好的稿件及引用的附件写入 pages/posts，并更新 publish-state.json。看过 Git diff 后，把文章和 publish-state.json 放进同一笔 Blog 提交。机器上的 Notes 不在相邻目录时，给两条同步命令都加 --notes <目录>。

## 原稿和发布稿

- publish.yml 的 courses 指定自动发现的课程目录。笔记文件名已有的课号会对应稳定的 URL，例如「第 04 课｜…」用 lesson-04，「附录A…」用 appendix-a。改标题、移动章节或改 Markdown 文件名时保留原课号，即可更新原地址。新课程笔记写一级标题即可，发布日期取 Notes 的 Git 记录。
- 需要准备后才能发的内容，在 Sec-Notes 放入 发布稿/<slug>/index.md，并和引用的配图一起提交。例如 发布稿/research/file-format/index.md 对应 /posts/research/file-format/。路径可用小写字母、数字、连字符和斜杠。
- Markdown 图片和本地 PDF 等附件使用相对于文稿的链接。脚本只读取同目录树里已提交且被引用的附件。Markdown 正文链接原样保留。已有 YAML front matter 会随稿件使用，draft: true 或 publish: false 的文章跳过。
- 已上线的《操作系统》第四课使用静态 SVG，需要更新时从 发布稿/operating-systems/lesson-04/index.md 同步。publish.yml 下的 reviewOnly 按博客路径保留这条规则。

## 处理冲突和下架

publish-state.json 记录接管后的原稿输出和 Blog 目录哈希。Blog 的正文或附件手改、附件缺失、路径冲突都会让本轮 --apply 停在写入前。若是有意在 Blog 手改，先将要保留的变动合到 Notes 的原稿或发布稿并提交。保留好差异后，把 Blog 对应文章恢复到与 publish-state.json 同一笔的发布版本，再运行同步。脚本也能接管与预期输出完全一致的 Blog 版本。

Notes 删除或移走来源后，预览会标记缺少来源，已发布的文件和 URL 保留。下架和旧 URL 跳转用单独的 Blog 提交处理。
