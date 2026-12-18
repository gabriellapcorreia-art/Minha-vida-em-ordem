"""Combine the verified mobile capture manifests into a landscape review PDF."""

import argparse
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path

from PIL import Image
from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas


AMORA = HexColor("#623858")
PEARL = HexColor("#FCF6F1")
SOFT = HexColor("#E8D8E1")
SECONDARY = HexColor("#79566F")
WIDTH, HEIGHT = landscape(A4)

SECTIONS = [
    "Primeiro acesso, Início e Aurora",
    "Agenda, metas, evolução e importação",
    "Áreas da vida, perfis e configurações",
]

LABELS = {
    "aurora": "Aurora",
    "evolucao": "Evolução",
    "saude": "Saúde",
    "financas": "Finanças",
    "avaliacao": "Avaliação",
    "vazia": "Vazia",
    "vazio": "Vazio",
    "planejamento": "Planejamento",
    "revisao": "Revisão",
    "personalizacao": "Personalização",
    "familia": "Família",
    "diario": "Diário",
    "fisica": "Física",
    "previa": "Prévia",
    "reposicao": "Reposição",
}


def load_manifest(directory, commit):
    manifest = json.loads((directory / "MANIFESTO.json").read_text())
    if manifest["commit"] != commit:
        raise ValueError(f"Revisão diferente no manifesto de {directory.name}")
    captures = manifest["captured"]
    for item in captures:
        name = item["file"]
        if name != Path(name).name or Path(name).suffix != ".png":
            raise ValueError("Nome inválido de captura")
        if sha256((directory / name).read_bytes()).hexdigest() != item["sha256"]:
            raise ValueError(f"Captura alterada: {name}")
    return [directory / item["file"] for item in captures]


def backdrop(pdf):
    pdf.setFillColor(PEARL)
    pdf.rect(0, 0, WIDTH, HEIGHT, fill=1, stroke=0)


def caption(path, commit):
    tokens = path.stem.removesuffix("-" + commit[:7]).split("-")
    if tokens[0].isdigit():
        tokens = tokens[1:]
    text = " ".join(LABELS.get(token, token) for token in tokens)
    return text[:1].upper() + text[1:]


def wrap(pdf, text, width):
    lines = [""]
    for word in text.split():
        candidate = " ".join(filter(None, [lines[-1], word]))
        if lines[-1] and pdf.stringWidth(candidate, "Helvetica", 11) > width:
            lines.append(word)
        else:
            lines[-1] = candidate
    return lines


def draw_capture(pdf, path, commit, index):
    column_width = (WIDTH - 80) / 3
    center = 40 + (index + 0.5) * column_width
    with Image.open(path) as picture:
        image = picture.convert("RGB")
        image.thumbnail((720, 1560), Image.Resampling.LANCZOS)
        width = min(212, 458 * image.width / image.height)
        height = width * image.height / image.width
        encoded = BytesIO()
        image.save(encoded, "JPEG", quality=92, optimize=True)
    encoded.seek(0)
    pdf.setStrokeColor(SOFT)
    pdf.roundRect(center - width / 2 - 3, 56, width + 6, height + 6, 8, stroke=1)
    pdf.drawImage(ImageReader(encoded), center - width / 2, 59, width, height)
    pdf.setFont("Helvetica", 11)
    pdf.setFillColor(AMORA)
    for line_index, line in enumerate(wrap(pdf, caption(path, commit), column_width - 18)):
        pdf.drawCentredString(center, 41 - line_index * 13, line)


def render(output, commit, sections):
    if output.exists():
        raise FileExistsError(output)
    pdf = canvas.Canvas(str(output), pagesize=(WIDTH, HEIGHT))
    pdf.setTitle("Minha Vida em Ordem — Revisão visual")
    pdf.setSubject("Capturas reais com dados fictícios da revisão " + commit)
    backdrop(pdf)
    pdf.setFillColor(AMORA)
    pdf.setFont("Times-Bold", 39)
    pdf.drawString(60, 450, "Minha Vida em Ordem")
    pdf.setFont("Helvetica", 18)
    pdf.drawString(62, 409, "Revisão visual 2027 · Rosé & Amora")
    pdf.setFillColor(SECONDARY)
    pdf.setFont("Helvetica", 12)
    pdf.drawString(62, 370, f"{sum(map(len, sections))} capturas reais do aplicativo · {commit[:7]} · Dados fictícios")
    pdf.drawString(62, 347, "Capturas em Chromium móvel, com área de visualização de 390 × 844 pixels CSS.")
    pdf.drawString(62, 324, "Material para avaliação visual. Homologação física no iPhone em etapa separada.")
    y = 255
    for index, (title, captures) in enumerate(zip(SECTIONS, sections)):
        pdf.setFillColor(AMORA)
        pdf.setFont("Helvetica-Bold", 13)
        label = f"{index + 1}. {title} · {len(captures)} capturas"
        pdf.drawString(62, y, label)
        pdf.linkRect("", f"section-{index}", (60, y - 5, 590, y + 14), relative=0, thickness=0)
        y -= 32
    pdf.showPage()
    for section, (title, captures) in enumerate(zip(SECTIONS, sections)):
        for offset in range(0, len(captures), 3):
            backdrop(pdf)
            if offset == 0:
                key = f"section-{section}"
                pdf.bookmarkPage(key)
                pdf.addOutlineEntry(title, key)
            pdf.setFont("Helvetica-Bold", 16)
            pdf.setFillColor(AMORA)
            pdf.drawString(41, HEIGHT - 36, title)
            pdf.setFont("Helvetica", 10)
            pdf.drawRightString(WIDTH - 41, HEIGHT - 36, f"{commit[:7]} · {pdf.getPageNumber()}")
            for index, path in enumerate(captures[offset : offset + 3]):
                draw_capture(pdf, path, commit, index)
            pdf.showPage()
    pdf.save()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("commit")
    parser.add_argument("output", type=Path)
    parser.add_argument("reference", type=Path)
    parser.add_argument("planning", type=Path)
    parser.add_argument("life_design", type=Path)
    args = parser.parse_args()
    directories = [args.reference, args.planning, args.life_design]
    render(args.output, args.commit, [load_manifest(path, args.commit) for path in directories])


if __name__ == "__main__":
    main()
