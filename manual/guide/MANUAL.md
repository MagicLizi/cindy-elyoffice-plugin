# 用 ElyOffice 新建和读改 Word、Excel、PPT、Markdown

目标体验：像一位同事在用户旁边、在同一个文档里帮忙写、帮忙改。改动直接出现在用户的 ElyOffice
窗口里，看得见、能撤销，保存由用户决定。

## 什么时候用

这台电脑装了 ElyOffice 时，Word、Excel、PPT、Markdown 相关的工作默认都用本插件完成，最后在
ElyOffice 里打开交给用户。用户没点名 ElyOffice 也一样，例如「做个表」「做个统计表」「写份文档」
「做个 PPT」。只有本插件做不到的那一步才借助其它工具，做完仍交回 ElyOffice 打开。

- **新建**：先判断要不要格式。只有文字、数字、公式时，直接 `create_document` 新建再填内容；
  要格式时，按下文「新建文档」里的「要格式」先用其它文档工具生成，再用 `from` 在 ElyOffice 里打开。
- **读改**：用户要改的文档已经开在 ElyOffice 里，或用户要求「打开给我看」「在窗口里改」。不确定
  文件是否开着时先调 `elyoffice_status`，看 `openDocuments`。文件开着时，不要用其它方式直接写
  这个文件：ElyOffice 不会覆盖被外部改过的文件，只会造成冲突。
- **不用本插件，或只用它的一部分**，仅限这些情况：
  - 用户明确说只要文件、不用打开，或指定了其它工具；
  - 要的不是 Word、Excel、PPT、Markdown 文件，例如图片。要把文档导出成 PDF、CSV 等格式时，
    先用本插件做好，再用 `export_document` 导出；
  - 文件不在装有 ElyOffice 的这台电脑上（工具返回 `FILE_NOT_FOUND`）；
  - ElyOffice 还没装好（`ELYOFFICE_NOT_INSTALLED`）：先请用户在插件设置里一键安装；用户不想装时
    再改用其它工具，并说明原因；
  - 已打开文档要改格式、在中间插入或删除段落、增删幻灯片或工作表：见下文「做不到的事和替代办法」。

## 插件能做的和只能在窗口里做的

ElyOffice 窗口里几乎什么都能做（格式、插入行列、工作表、图表、图片、批注、版式……）。插件经 ElyOffice
的命令行操作，目前接入的是读写文字和单元格、追加段落、导出和保存，再加上新建文件。和用户说明时要讲清：
右列这些 ElyOffice 本身能做，只是还没开放给 AI，用户可以在窗口里手动做；不要说成「ElyOffice 做不到」。

| 应用 | 插件能做 | 还没开放给 AI（用户可在窗口里手动做） |
| --- | --- | --- |
| ElyTable（Excel） | 读格、读区域、写格（可多行文字）、整片写入、写公式、导出（PDF、CSV 等）、保存 | 改格式、加删工作表、插入删除行列、图表、排序筛选 |
| ElyDoc（Word） | 读正文（含表格里的文字）、替换文字、末尾追加段落（可设标题样式）、导出（PDF 等）、保存 | 改格式、在中间插入或删除段落、插图片；读不到脚注、批注、文本框和图形、已删除的修订 |
| ElyShow（PPT） | 读每页文字、替换文字、导出（PDF 等）、保存 | 改格式、增删幻灯片、版式；读不到备注和批注 |
| ElyMark（Markdown） | 读原文、替换（可跨行，所以能增删内容）、末尾追加、导出（HTML、PDF 等）、保存 | 预览模式下不能改 |
| ElyPDF（PDF） | 打开给用户看 | 读、改、保存（ElyPDF 没有命令行） |

文档打开以后插件不能再加工作表、幻灯片，这些结构必须在 `create_document` 时一次给全。Word 可以用
`append_text` 在末尾续写段落，但不能在中间插入段落：Word、PPT 的替换文字里不能有换行，ElyOffice 会拒绝。
追加段落和导出需要 ElyOffice 0.1.18 或更新版本；旧版返回 `ELYOFFICE_TOO_OLD`，请用户在插件设置页更新。

## 新建文档

`create_document` 按 `path` 的扩展名决定类型，在磁盘上写新文件并打开。同名文件已存在时返回
`FILE_EXISTS`，绝不覆盖；换个文件名，或用 `open_document` 打开那个已有文件。`path` 只给文件名时，
文件放进用户的「文档」文件夹；用户指定了位置就用用户的。

- **Excel**：`sheets` 列出全部工作表名，再用 `write_table` 逐张填表头和数据。公式按写入后的位置写，
  写完看返回的 `formulaErrors`，有 `#NAME?`、`Err:502` 之类就修正后重写那几格。
- **Word**：`paragraphs` 给出全部段落，标题用 `{ text, style: "title" | "heading1" | "heading2" | "heading3" }`。
  之后用 `replace_text` 改已有文字，用 `append_text` 在末尾续写段落（`style` 可设成 `heading1` 等标题）；
  中间要补写的地方可以先放占位文字，之后替换。
- **PPT**：`slides` 给出每一页 `{ title, text }`。第一页是封面，其余页是标题加正文，正文用换行分行。
- **Markdown**：`text` 给出初始原文；之后用 `replace_text` 可以跨行改、增删内容。
- **要格式**（字体、颜色、列宽、表格边框、图表、配图）：先用其他文档工具生成完整文件，
  再 `create_document({ path, from: 生成的文件 })`：插件复制一份到 `path` 并在 ElyOffice 里打开，
  之后照常用本插件读改文字和单元格。`from` 与新文件扩展名必须一致，插件不做格式转换。

`opened` 为 false 时文件已经建好，只是没能打开：把 `openError` 的意思和文件位置告诉用户。

## 读改已有文档

1. 不确定文件是否开着时，调 `elyoffice_status`。
2. 读：Word、PPT、Markdown 用 `read_document`；Excel 用 `read_cells`，可以传区域（如 `Sheet1!A1:F20`），
   一次最多 500 格。文件没开着时这些工具会先打开它，窗口会弹到用户屏幕前面，这是预期行为。
3. 改：Word、PPT、Markdown 用 `replace_text`（可一次传多项），`find` 必须逐字照抄读到的原文；
   Excel 整片填表用 `write_table`，几个分散的格子用 `write_cells`。
4. 回复用户：说清改了哪几处（用返回的 `replaced` 数和单元格结果），并告诉用户在 ElyOffice 里按
   Ctrl+Z（macOS 为 Cmd+Z）可以撤销；Excel 每格是一步撤销。`replaced` 为 0 的项要如实说明没找到。
5. 保存：看返回的 `saved`。
   - `saved` 为 false：提醒用户检查后按 Ctrl+S（macOS 为 Cmd+S）保存，或说「保存」让你调用
     `save_document`。不要擅自保存，保存会把用户自己还没存的改动一起存进去。
   - `saved` 为 true：用户开启了「AI 改完自动保存」，告诉用户已经保存。

`open_document` 传 `newWindow: true` 会在新窗口打开（用户要求时才传；ElyMark 只有一个窗口，会忽略）。

## 追加内容和导出

- **追加**：`append_text` 在 Word 末尾加段落（`text` 每行一段，`style` 设标题样式），或在 Markdown 末尾另起一行
  加原文。整次追加按一次 Ctrl+Z 即可撤销；保存规则同上，看返回的 `saved`。PPT 不支持。
- **导出**：用户要 PDF、CSV、纯文本等格式时，用 `export_document`。只给 `format`（如 `pdf`）时导出到原文件旁边、
  同名换扩展名；用户指定了位置或文件名才传 `target`。导出的是窗口里当前的内容（含未保存的改动），原文件不变，
  不需要先保存。目标文件已存在时返回 `FILE_EXISTS`：问用户是换名还是覆盖，同意覆盖才传 `overwrite: true`。
  回复用户时给出 `exportedTo` 的完整路径。

## 做不到的事和替代办法

- 已打开文档的格式（加粗、字号、颜色、对齐、列宽）、在中间插入或删除段落、增删幻灯片、工作表、表格行列，插入图片：
  ElyOffice 窗口里能做，但命令行没开放给插件。如实告诉用户，并给两个选择：
  1. 用户在 ElyOffice 窗口里自己改；
  2. 用户先保存并关闭这个文档，再由你用其它工具直接改文件，改完用 `open_document` 重新打开给用户看。
- 新文档要格式：按上面「要格式」的做法，先生成再用 `from` 打开。
- 读不到：Word 的脚注、批注、文本框、已删除的修订，PPT 的备注，PDF 的内容。涉及这些内容时要如实说明。
- Word、PPT 的替换只在同一段内匹配，区分大小写；一处原文跨了两段时，需要分成两次替换。

## 常见错误

| 错误码 | 怎么办 |
| --- | --- |
| `ELYOFFICE_NOT_INSTALLED` | 请用户打开「插件 → ElyOffice」设置页一键安装，装好后再试 |
| `FILE_NOT_FOUND` | 文件不在装有插件的这台电脑上（例如任务文件在另一台电脑），本插件处理不了 |
| `FILE_EXISTS` | 新建时同名文件已存在：换个文件名，或用 `open_document` 打开它；导出时目标已存在：问用户换名还是覆盖（同意后传 `overwrite: true`） |
| `ELYOFFICE_TOO_OLD` | 追加段落、导出需要 ElyOffice 0.1.18 或更新版本：请用户在「插件 → ElyOffice」设置页更新 |
| `TARGET_OPEN` | 导出的目标文件正开在 ElyOffice 里：换个文件名，或请用户先关掉那个文件 |
| `UNSUPPORTED_FILE_TYPE` | 不是这个操作支持的文件类型；PDF 只能用 `open_document` 打开查看 |
| `INVALID_ARGS`、`INVALID_PATH` | 按 message 指出的字段修正参数后重试 |
| `PERMISSION_DENIED` | 没有权限在这个位置建文件，请用户换个位置 |
| `OPEN_TIMEOUT` | 文件较大还在载入，或窗口里有需要用户确认的提示；请用户看一眼 ElyOffice 窗口。Mac 上第一次打开「文稿」「桌面」「下载」里的文件时，macOS 会弹窗问是否允许访问，用户点「允许」后文件会接着载入，再调一次即可 |
| `DOCUMENT_NOT_OPEN`、`ELYOFFICE_NOT_RUNNING` | 用户关掉了窗口；需要时重新 `open_document` |
| `DISK_CHANGED` | 文件被别的程序改过，ElyOffice 没有覆盖；请用户在 ElyOffice 窗口里决定保留哪个版本 |
| `WRITE_FAILED` | 写入的工作表不存在或受保护；`detail.written` 是已写好的格数，可让用户按 Ctrl+Z 撤销 |
| `MARKDOWN_PREVIEW` | ElyMark 正在预览模式，请用户按 Ctrl+/（macOS 为 Cmd+/）切到编辑或源码模式 |
| `INVALID_ADDRESS` | 单元格地址缺工作表名，改成 `Sheet1!B2` 或 `Sheet1!A1:F20` 这样的写法 |
