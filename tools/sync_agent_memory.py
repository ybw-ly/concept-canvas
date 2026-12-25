#!/usr/bin/env python3
"""把所有 Cherry Agent 的 USER.md 同步为同一份「笔记工具约定」。

单一来源：<WORKSPACE>\\NoteVault\\_docs\\AGENT-笔记约定.md
注入方式：在 USER.md 末尾维护一个 <!-- WEAVE-NOTES-START --> ... <!-- WEAVE-NOTES-END --> 标记块，
重复运行只会替换标记块，不动其他内容。

用法：
    python sync_agent_memory.py            # 同步全部 Agent
    python sync_agent_memory.py --dry-run  # 只看会改哪些文件
    python sync_agent_memory.py --list     # 列出识别到的 Agent
"""

import argparse
import os
import shutil
import sys
from pathlib import Path

AGENTS_ROOT = Path(
    os.environ.get(
        "CHERRY_AGENTS_DIR",
        r"<HOME>\AppData\Roaming\CherryStudio\Data\Agents",
    )
)
CANONICAL = Path(
    os.environ.get("WEAVE_AGENT_DOC", r"<WORKSPACE>\NoteVault\_docs\AGENT-笔记约定.md")
)
MARK_START = "<!-- WEAVE-NOTES-START -->"
MARK_END = "<!-- WEAVE-NOTES-END -->"

# 非 Agent 的保留目录
SKIP_DIRS = {"system", "t-default", "w-default"}

BLOCK = """{start}
## 笔记工具约定（全局，所有 Agent 共用）

- **「我们的笔记工具」＝「织 · 概念画布」**：项目在 `<WORKSPACE>\\agentworkplace3\\weave`，只认 `.weave.json`，不把 Markdown 当正式笔记载体。
- 笔记库（全局）：`<WORKSPACE>\\NoteVault`（`WEAVE_VAULT` 可覆盖）。做笔记/知识整理类任务时，默认产出 `.weave.json` 放进这里，而不是只交 Markdown。
- 写入方式：
  - 启动器在跑：走本地 API `http://localhost:5179/api/library`（`GET /api/library` 列表，`GET /api/library/file?file=相对路径` 读，`POST /api/library/save` 存，body 为 `{{"file":"主题/名称.weave.json","project":{{...}}}}`）。
  - 启动器没跑：直接读写 `<WORKSPACE>\\NoteVault` 下的 `.weave.json`，按主题建子目录。
- 画布模型：实体（Entity）全局；卡片是实体在某张画布的一次出现；连线表达陈述之间的关系（支撑/前置/限定/反例/推论）。结构化优先，不要拆成孤立最小概念。
- 原文是笔记主轴：直接读取原 PDF，项目用 `documentIds` 关联全局电子书，卡片 `documentRefs` 只存 `documentId/page/quote`，不要把正文拆进笔记；共享术语库在 `<WORKSPACE>\\NoteVault\\_references\\glossary.json`。
- 新建默认用「空白结构」，按笔记用途自行设计画布，不强制套用统一分析框架；调查/推理/跑团可用「线索调查结构」。脚本可用 `C:\\py\\python.exe -I <WORKSPACE>\\agentworkplace3\\tools\\weave_note.py init 主题/笔记名 --template blank`，写后运行 `C:\\py\\python.exe -I <WORKSPACE>\\agentworkplace3\\tools\\weave_note.py validate`。
- 字段与骨架、完整约定见：`<WORKSPACE>\\NoteVault\\_docs\\AGENT-笔记约定.md`；工具说明见 `<WORKSPACE>\\agentworkplace3\\weave\\README.md`。
- 不要因为工具列表里没有织的 MCP 就只写 Markdown——先走上面的 API 或直接读写笔记库。
{end}
"""


def is_agent_dir(d: Path) -> bool:
    if not d.is_dir() or d.name in SKIP_DIRS or d.name.startswith("."):
        return False
    return any((d / n).exists() for n in ("SOUL.md", "USER.md", "memory"))


def find_agents() -> list[Path]:
    if not AGENTS_ROOT.is_dir():
        raise SystemExit(f"找不到 Agent 目录：{AGENTS_ROOT}")
    return sorted(d for d in AGENTS_ROOT.iterdir() if is_agent_dir(d))


def apply_block(text: str) -> str:
    block = BLOCK.format(start=MARK_START, end=MARK_END).strip() + "\n"
    i = text.find(MARK_START)
    j = text.find(MARK_END)
    if i != -1 and j != -1 and j > i:
        prefix = text[:i].rstrip()
        rest = text[j + len(MARK_END):].lstrip("\n")
        return (prefix + "\n\n" if prefix else "") + block + rest
    if not text.strip():
        return block
    return text.rstrip() + "\n\n" + block


def backup_once(path: Path) -> None:
    bak = path.with_name(path.name + ".weave-bak")
    if path.exists() and not bak.exists():
        shutil.copy2(path, bak)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--list", action="store_true")
    args = ap.parse_args()

    if not CANONICAL.exists():
        raise SystemExit(f"找不到约定文件：{CANONICAL}")

    agents = find_agents()
    if args.list:
        for d in agents:
            print(f"{d.name}\t{d}")
        return 0

    changed = 0
    for d in agents:
        path = d / "USER.md"
        old = path.read_text(encoding="utf-8") if path.exists() else ""
        new = apply_block(old)
        if new == old:
            print(f"= {d.name} 无需改动")
            continue
        changed += 1
        if args.dry_run:
            print(f"~ {d.name} 将更新 {path}")
            continue
        backup_once(path)
        path.write_text(new, encoding="utf-8", newline="\n")
        print(f"+ {d.name} 已写入 {path}")

    print(f"\n完成：{changed} 个 Agent 需要更新（共 {len(agents)} 个）。")
    if args.dry_run:
        print("（dry-run，未实际写入）")
    else:
        print("提示：已存在的 USER.md 已备份为 *.weave-bak（仅首次）。")
    return 0


if __name__ == "__main__":
    sys.exit(main())
