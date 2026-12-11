"""
裁剪界面字体：从本机 Windows 自带的思源系 Noto 字体（SIL OFL 1.1）取常用字，输出到 src/assets/fonts/。

字符范围 = GB2312 全部汉字 + 常用标点与符号 + 本仓库数据和源码里出现过的所有字。
范围外的生僻字由 CSS 回退到系统微软雅黑 / 宋体。

用法：python scripts/build_fonts.py（需要 fonttools 与 brotli）
"""

from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "src" / "assets" / "fonts"
FONT_DIR = Path("C:/Windows/Fonts")

JOBS = [
    # 源文件, 输出名, 家族名, 保留的字重范围
    ("NotoSansSC-VF.ttf", "underlens-sans.woff2", "UnderLens Sans", (300, 900)),
    ("NotoSerifSC-VF.ttf", "underlens-serif.woff2", "UnderLens Serif", (600, 900)),
]


def collect_chars() -> set[int]:
    chars: set[int] = set()
    for hi in range(0xA1, 0xF8):
        for lo in range(0xA1, 0xFF):
            try:
                chars.update(ord(c) for c in bytes((hi, lo)).decode("gb2312"))
            except UnicodeDecodeError:
                continue
    chars.update(range(0x20, 0x7F))
    chars.update(range(0xA0, 0x100))
    chars.update(ord(c) for c in "‘’“”…—–·•‰′″←↑→↓≥≤≠≈×÷±°μΩ√∞①②③④⑤⑥￥％－～（）【】《》「」『』、。，；：？！")
    sources = list((ROOT / "data").glob("*.json")) + list((ROOT / "src").rglob("*.ts*"))
    for path in sources:
        chars.update(ord(c) for c in path.read_text(encoding="utf-8") if ord(c) > 0x7F)
    return chars


def rename(font: TTFont, family: str) -> None:
    name = font["name"]
    for record in list(name.names):
        if record.nameID in (1, 3, 4, 6, 16, 17, 21, 22, 25):
            name.removeNames(nameID=record.nameID)
    for name_id, value in (
        (1, family),
        (2, "Regular"),
        (3, f"{family} subset"),
        (4, family),
        (6, family.replace(" ", "")),
    ):
        name.setName(value, name_id, 3, 1, 0x409)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    chars = collect_chars()
    for src, dst, family, (lo, hi) in JOBS:
        font = TTFont(FONT_DIR / src)
        options = subset.Options()
        options.flavor = "woff2"
        options.layout_features = ["ccmp", "locl", "kern", "liga"]
        options.name_IDs = ["*"]
        options.notdef_outline = True
        options.drop_tables += ["vhea", "vmtx", "VORG"]
        subsetter = subset.Subsetter(options)
        subsetter.populate(unicodes=chars)
        subsetter.subset(font)
        font = instancer.instantiateVariableFont(font, {"wght": (lo, lo, hi)})
        rename(font, family)
        target = OUT / dst
        font.flavor = "woff2"
        font.save(target)
        print(f"{dst}: {font['maxp'].numGlyphs} glyphs, {target.stat().st_size / 1024 / 1024:.2f} MB")


if __name__ == "__main__":
    main()
