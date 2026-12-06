#!/usr/bin/env python3
"""Build the combined DiveeOI scientific research PDF from Markdown chapters."""

from __future__ import annotations

import html
import re
from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_LEFT, TA_RIGHT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.graphics.shapes import Drawing, String
from reportlab.graphics.charts.barcharts import VerticalBarChart
from reportlab.graphics.charts.legends import Legend
from reportlab.lib.utils import ImageReader
from reportlab.platypus import (
    BaseDocTemplate,
    Image,
    Frame,
    PageBreak,
    PageTemplate,
    Paragraph,
    Preformatted,
    Spacer,
    Table,
    TableStyle,
)

ROOT = Path(__file__).resolve().parent
OUTPUT = ROOT / "DiveeOI-Scientific-Research.pdf"
CHAPTERS = [
    ROOT / "01-scientific-project.md",
    ROOT / "02-coenx-video.md",
    ROOT / "03-targeted-learning.md",
    ROOT / "04-voice-mode.md",
    ROOT / "05-adaptive-performance.md",
    ROOT / "06-methodology-and-experiments.md",
    ROOT / "07-results-conclusions-applications.md",
    ROOT / "09-data-graphs.md",
    ROOT / "10-benchmarks-and-visual-evidence.md",
    ROOT / "08-references.md",
]

FONT_REGULAR = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
FONT_BOLD = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
FONT_MONO = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf"
FONT_ARABIC = "/usr/share/fonts/truetype/noto/NotoSansArabic-Regular.ttf"

pdfmetrics.registerFont(TTFont("DiveeSans", FONT_REGULAR))
pdfmetrics.registerFont(TTFont("DiveeSans-Bold", FONT_BOLD))
pdfmetrics.registerFont(TTFont("DiveeMono", FONT_MONO))
if Path(FONT_ARABIC).exists():
    pdfmetrics.registerFont(TTFont("DiveeArabic", FONT_ARABIC))

styles = getSampleStyleSheet()
styles.add(ParagraphStyle(
    name="CoverTitle", fontName="DiveeSans-Bold", fontSize=23, leading=30,
    textColor=colors.HexColor("#142B4A"), alignment=TA_CENTER, spaceAfter=14,
))
styles.add(ParagraphStyle(
    name="CoverSubtitle", fontName="DiveeSans", fontSize=12, leading=18,
    textColor=colors.HexColor("#40566F"), alignment=TA_CENTER, spaceAfter=8,
))
styles.add(ParagraphStyle(
    name="H1x", fontName="DiveeSans-Bold", fontSize=18, leading=23,
    textColor=colors.HexColor("#173B65"), spaceBefore=12, spaceAfter=10,
))
styles.add(ParagraphStyle(
    name="H2x", fontName="DiveeSans-Bold", fontSize=13.2, leading=17,
    textColor=colors.HexColor("#24527A"), spaceBefore=10, spaceAfter=6,
))
styles.add(ParagraphStyle(
    name="H3x", fontName="DiveeSans-Bold", fontSize=10.5, leading=14,
    textColor=colors.HexColor("#34495E"), spaceBefore=8, spaceAfter=4,
))
styles.add(ParagraphStyle(
    name="Bodyx", fontName="DiveeSans", fontSize=8.4, leading=12.2,
    textColor=colors.HexColor("#202A35"), spaceAfter=5,
))
styles.add(ParagraphStyle(
    name="Smallx", fontName="DiveeSans", fontSize=7.1, leading=9.2,
    textColor=colors.HexColor("#263442"),
))
styles.add(ParagraphStyle(
    name="TableHeadx", fontName="DiveeSans-Bold", fontSize=7.2, leading=9,
    textColor=colors.white,
))
styles.add(ParagraphStyle(
    name="CodeX", fontName="DiveeMono", fontSize=7.1, leading=9,
    backColor=colors.HexColor("#F2F5F8"), borderPadding=5,
))
styles.add(ParagraphStyle(
    name="ArabicX", fontName="DiveeArabic" if Path(FONT_ARABIC).exists() else "DiveeSans",
    fontSize=13, leading=22, alignment=TA_RIGHT, textColor=colors.HexColor("#173B65"),
))


def inline_markup(value: str) -> str:
    value = html.escape(value, quote=False)
    value = re.sub(r"`([^`]+)`", r'<font name="DiveeMono" size="7.5">\1</font>', value)
    value = re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", value)
    value = re.sub(r"(?<!\*)\*([^*]+)\*(?!\*)", r"<i>\1</i>", value)
    value = re.sub(r"\[([^\]]+)\]\(([^)]+)\)", r'<u>\1</u> <font size="6">[\2]</font>', value)
    return value


def split_table_row(line: str) -> list[str]:
    return [cell.strip() for cell in line.strip().strip("|").split("|")]


def is_separator_row(line: str) -> bool:
    cells = split_table_row(line)
    return bool(cells) and all(re.fullmatch(r":?-{3,}:?", c.replace(" ", "")) for c in cells)


def make_table(lines: list[str], width: float):
    parsed = [split_table_row(line) for line in lines if line.strip()]
    parsed = [row for row in parsed if not is_separator_row("|" + "|".join(row) + "|")]
    if not parsed:
        return None
    cols = max(len(row) for row in parsed)
    normalized = [row + [""] * (cols - len(row)) for row in parsed]
    data = []
    for ri, row in enumerate(normalized):
        cells = []
        for cell in row:
            markup = inline_markup(cell)
            style = styles["TableHeadx"] if ri == 0 else styles["Smallx"]
            cells.append(Paragraph(markup, style))
        data.append(cells)
    col_widths = [width / cols] * cols
    table = Table(data, colWidths=col_widths, repeatRows=1, hAlign="LEFT")
    table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#244D73")),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("BACKGROUND", (0, 1), (-1, -1), colors.HexColor("#F7F9FB")),
        ("GRID", (0, 0), (-1, -1), 0.35, colors.HexColor("#CBD5DF")),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 4),
        ("RIGHTPADDING", (0, 0), (-1, -1), 4),
        ("TOPPADDING", (0, 0), (-1, -1), 4),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
    ]))
    return table


def parse_markdown(path: Path, available_width: float):
    lines = path.read_text(encoding="utf-8").splitlines()
    story = []
    paragraph: list[str] = []
    code: list[str] = []
    in_code = False

    def flush_paragraph():
        if not paragraph:
            return
        text = " ".join(part.strip() for part in paragraph).strip()
        if text:
            if re.search(r"[\u0600-\u06FF]", text) and len(text) < 100:
                story.append(Paragraph(html.escape(text, quote=False), styles["ArabicX"]))
            else:
                story.append(Paragraph(inline_markup(text), styles["Bodyx"]))
        paragraph.clear()

    i = 0
    while i < len(lines):
        line = lines[i]
        if line.startswith("```"):
            flush_paragraph()
            if in_code:
                story.append(Preformatted("\n".join(code), styles["CodeX"], maxLineLength=100))
                story.append(Spacer(1, 5))
                code.clear()
                in_code = False
            else:
                in_code = True
            i += 1
            continue
        if in_code:
            code.append(line)
            i += 1
            continue
        if not line.strip():
            flush_paragraph()
            i += 1
            continue
        if line.strip() == "---":
            flush_paragraph()
            story.append(Spacer(1, 5))
            i += 1
            continue
        if line.lstrip().startswith("|"):
            flush_paragraph()
            table_lines = []
            while i < len(lines) and lines[i].lstrip().startswith("|"):
                table_lines.append(lines[i])
                i += 1
            table = make_table(table_lines, available_width)
            if table:
                story.append(table)
                story.append(Spacer(1, 7))
            continue
        if line.startswith("# "):
            flush_paragraph()
            story.append(Paragraph(inline_markup(line[2:].strip()), styles["H1x"]))
            i += 1
            continue
        if line.startswith("## "):
            flush_paragraph()
            story.append(Paragraph(inline_markup(line[3:].strip()), styles["H2x"]))
            i += 1
            continue
        if line.startswith("### "):
            flush_paragraph()
            story.append(Paragraph(inline_markup(line[4:].strip()), styles["H3x"]))
            i += 1
            continue
        if line.startswith("- ") or re.match(r"^\d+\. ", line):
            flush_paragraph()
            list_lines = []
            while i < len(lines) and (lines[i].startswith("- ") or re.match(r"^\d+\. ", lines[i])):
                list_lines.append(lines[i])
                i += 1
            for item in list_lines:
                item = re.sub(r"^(?:- |\d+\. )", "", item)
                story.append(Paragraph("• " + inline_markup(item), styles["Bodyx"]))
            continue
        m_img = re.match(r"^!\[([^\]]*)\]\(([^)]+)\)\s*$", line)
        if m_img:
            flush_paragraph()
            img_path = ROOT / m_img.group(2).strip()
            if img_path.exists():
                irw = ImageReader(str(img_path))
                iw, ih = irw.getSize()
                w = available_width
                h = w * ih / iw
                if h > 460:
                    h = 460
                    w = h * iw / ih
                story.append(Image(str(img_path), width=w, height=h))
                story.append(Spacer(1, 4))
                if m_img.group(1).strip():
                    story.append(Paragraph(inline_markup(m_img.group(1).strip()), styles["Smallx"]))
                    story.append(Spacer(1, 8))
            else:
                story.append(Paragraph(f"[missing image: {m_img.group(2)}]", styles["Smallx"]))
            i += 1
            continue
        if line.startswith("> "):
            flush_paragraph()
            story.append(Paragraph("<i>" + inline_markup(line[2:]) + "</i>", styles["Bodyx"]))
            i += 1
            continue
        paragraph.append(line)
        i += 1

    flush_paragraph()
    if in_code and code:
        story.append(Preformatted("\n".join(code), styles["CodeX"], maxLineLength=100))
    return story


def draw_page(canvas, doc):
    canvas.saveState()
    w, h = A4
    canvas.setStrokeColor(colors.HexColor("#D5DEE8"))
    canvas.setLineWidth(0.5)
    canvas.line(18 * mm, 15 * mm, w - 18 * mm, 15 * mm)
    canvas.setFont("DiveeSans", 7)
    canvas.setFillColor(colors.HexColor("#66788A"))
    canvas.drawString(18 * mm, 10 * mm, "DiveeOI Scientific Research | 2026-12-04")
    canvas.drawRightString(w - 18 * mm, 10 * mm, f"Page {doc.page}")
    canvas.restoreState()


class ResearchDocTemplate(BaseDocTemplate):
    def __init__(self, filename):
        super().__init__(filename, pagesize=A4, rightMargin=18*mm, leftMargin=18*mm,
                         topMargin=17*mm, bottomMargin=22*mm, title="DiveeOI Scientific Research")
        frame = Frame(self.leftMargin, self.bottomMargin, self.width, self.height, id="normal")
        self.addPageTemplates([PageTemplate(id="research", frames=[frame], onPage=draw_page)])



def make_bar_chart(title, categories, series, maximum, step, series_names=None, number_format="%d"):
    drawing = Drawing(500, 205)
    drawing.add(String(12, 188, title, fontName="DiveeSans-Bold", fontSize=10, fillColor=colors.HexColor("#173B65")))
    chart = VerticalBarChart()
    chart.x = 48
    chart.y = 38
    chart.width = 420
    chart.height = 135
    chart.data = series
    chart.categoryAxis.categoryNames = categories
    chart.categoryAxis.labels.fontName = "DiveeSans"
    chart.categoryAxis.labels.fontSize = 7
    chart.valueAxis.labels.fontName = "DiveeSans"
    chart.valueAxis.labels.fontSize = 7
    chart.valueAxis.valueMin = 0
    chart.valueAxis.valueMax = maximum
    chart.valueAxis.valueStep = step
    chart.valueAxis.labelTextFormat = number_format
    chart.bars[0].fillColor = colors.HexColor("#2E6F9E")
    if len(series) > 1:
        chart.bars[1].fillColor = colors.HexColor("#D6A84B")
        legend = Legend()
        legend.x = 350
        legend.y = 174
        legend.fontName = "DiveeSans"
        legend.fontSize = 7
        legend.colorNamePairs = [
            (colors.HexColor("#2E6F9E"), (series_names or ["Series 1", "Series 2"])[0]),
            (colors.HexColor("#D6A84B"), (series_names or ["Series 1", "Series 2"])[1]),
        ]
        drawing.add(legend)
    drawing.add(chart)
    return drawing


def main():
    story = [
        Spacer(1, 35 * mm),
        Paragraph("DIVEEOI SCIENTIFIC RESEARCH", styles["CoverTitle"]),
        Paragraph("Coenx Video • Targeted Learning • Voice Mode • Adaptive Performance", styles["CoverSubtitle"]),
        Spacer(1, 8 * mm),
        Paragraph("An Integrated Systems Study of Media Generation, Evidence-Grounded Learning, Speech Interaction, and Resource Adaptation", styles["CoverSubtitle"]),
        Spacer(1, 14 * mm),
        Paragraph("دراسة علمية لتقييم أنظمة DiveeOI", styles["ArabicX"]),
        Spacer(1, 18 * mm),
        Paragraph("Repository checkpoint: feature/tl-coenx-binary @ 0864839", styles["CoverSubtitle"]),
        Paragraph("Research date: 4 December 2026", styles["CoverSubtitle"]),
        Spacer(1, 10 * mm),
        Paragraph("Evidence status: architecture inspected; selected tests and microbenchmarks executed; full multi-system controlled evaluation remains proposed.", styles["Bodyx"]),
        PageBreak(),
        Paragraph("Contents", styles["H1x"]),
    ]
    for path in CHAPTERS:
        story.append(Paragraph(path.stem.replace("-", " ").title(), styles["Bodyx"]))
    story.append(PageBreak())

    doc = ResearchDocTemplate(str(OUTPUT))
    for index, path in enumerate(CHAPTERS):
        story.extend(parse_markdown(path, doc.width))
        if index != len(CHAPTERS) - 1:
            story.append(PageBreak())
    doc.build(story)
    print(f"Created {OUTPUT}")
    print(f"Bytes: {OUTPUT.stat().st_size}")
    print(f"Chapters: {len(CHAPTERS)}")


if __name__ == "__main__":
    main()
