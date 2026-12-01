#!/usr/bin/env python3
"""Extrae el catálogo NMX-I-27001/27002-NYCE-2022 desde los PDF de docs/normas/.

Uso:
    python3 -m venv .venv-normas
    .venv-normas/bin/pip install -r scripts/requirements-normas.txt
    .venv-normas/bin/python scripts/extract-normas.py

Salidas en packages/catalog/data/ (ver docs/DECISIONS.md D-03 y D-04):
    nmx-27001.full.json  texto completo de cláusulas 4–10 y Anexo A   (NO se versiona)
    nmx-27002.full.json  controles con propósito, guía y atributos   (NO se versiona)
    nmx-index.json       solo códigos y títulos                       (se versiona)

Los encabezados y pies de página se descartan por posición (coordenadas de
pdfplumber), no por expresiones regulares sobre el texto.
"""

from __future__ import annotations

import argparse
import glob
import hashlib
import json
import os
import re
import sys
import unicodedata

try:
    import pdfplumber
except ImportError:  # pragma: no cover
    sys.exit(
        "Falta pdfplumber. Instálalo con:\n"
        "  python3 -m venv .venv-normas && .venv-normas/bin/pip install -r scripts/requirements-normas.txt"
    )

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
NORMAS_DIR = os.path.join(ROOT, "docs", "normas")
OUT_DIR = os.path.join(ROOT, "packages", "catalog", "data")

# Área útil de la página (puntos). Arriba: encabezado con nombre y folio.
# Abajo: aviso de derechos de autor.
HEADER_BOTTOM = 100
FOOTER_TOP = 750
HEADING_MAX_X0 = 90

ATTRIBUTE_DIMENSIONS = [
    "controlType",
    "securityProperty",
    "cyberConcept",
    "operationalCapability",
    "securityDomain",
]

SECTION_LABELS = {
    "Control": "control",
    "Propósito": "purpose",
    "Finalidad": "purpose",
    "Orientación": "guidance",
    "Otros datos": "otherInfo",
    "Otra información": "otherInfo",
}

THEME_TITLES = {
    "5": "Controles organizacionales",
    "6": "Controles de personas",
    "7": "Controles físicos",
    "8": "Controles tecnológicos",
}


# ---------------------------------------------------------------- utilidades


def sha256(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 16), b""):
            h.update(chunk)
    return h.hexdigest()


def find_pdf(number: str) -> str:
    matches = sorted(glob.glob(os.path.join(NORMAS_DIR, f"*NMX-I-{number}-NYCE-2022*.pdf")))
    if not matches:
        sys.exit(f"No se encontró el PDF de la NMX-I-{number}-NYCE-2022 en {NORMAS_DIR}")
    return matches[0]


def clean_spaces(s: str) -> str:
    s = unicodedata.normalize("NFC", s)
    s = s.replace("­", "").replace(" ", " ")
    return re.sub(r"\s+", " ", s).strip()


def bold_ratio(line: dict) -> float:
    chars = [c for c in line["chars"] if c["text"].strip()]
    if not chars:
        return 0.0
    return sum("Bold" in c["fontname"] for c in chars) / len(chars)


def body_lines(page, exclude_bboxes=()):
    """Líneas de texto dentro del área útil, fuera de las tablas indicadas."""

    def keep(obj):
        if obj.get("top", 0) < HEADER_BOTTOM or obj.get("top", 0) > FOOTER_TOP:
            return False
        for x0, top, x1, bottom in exclude_bboxes:
            if obj["x0"] >= x0 - 1 and obj["x1"] <= x1 + 1 and obj["top"] >= top - 1 and obj["bottom"] <= bottom + 1:
                return False
        return True

    filtered = page.filter(keep)
    lines = []
    for l in filtered.extract_text_lines(keep_blank_chars=False):
        text = unicodedata.normalize("NFC", l["text"]).strip()
        if not text or text == "©":
            continue
        lines.append(
            {
                "text": text,
                "x0": l["x0"],
                "top": l["top"],
                "bold": bold_ratio(l),
                "size": max(c["size"] for c in l["chars"]),
                "page": page.page_number,
            }
        )
    return lines


LIST_ITEM = re.compile(r"^([a-z]\)|\d+\)|[-–•·]\s|NOTA|Nota)")


def join_paragraphs(lines: list[str]) -> str:
    """Une líneas cortadas por el ancho de página, respetando listas y párrafos."""
    out: list[str] = []
    for raw in lines:
        line = clean_spaces(raw)
        if not line:
            continue
        if not out:
            out.append(line)
            continue
        prev = out[-1]
        new_block = LIST_ITEM.match(line) or prev.endswith((".", ":", ";")) and line[:1].isupper()
        if new_block:
            out.append(line)
        elif prev.endswith("-") and not prev.endswith(" -"):
            out[-1] = prev[:-1] + line
        else:
            out[-1] = prev + " " + line
    return "\n".join(out)


def normalize_title(title: str) -> str:
    """Forma de comparación de títulos: sin mayúsculas, acentos ni puntuación."""
    t = unicodedata.normalize("NFD", title.lower())
    t = "".join(c for c in t if unicodedata.category(c) != "Mn")
    t = re.sub(r"[^a-z0-9 ]", " ", t)
    return re.sub(r"\s+", " ", t).strip()


# ------------------------------------------------------------------- 27001

CLAUSE_HEADING = re.compile(r"^(\d{1,2}(?:\.\d+){0,2})\s+(\S.*)$")
TOC_ENTRY = re.compile(r"\s\d{1,3}$")


def extract_27001(path: str) -> dict:
    pdf = pdfplumber.open(path)

    # Cláusulas 4–10: desde "4 Contexto…" hasta "11 Concordancia…".
    clauses: list[dict] = []
    current = None
    body: list[str] = []
    in_scope = False
    annex_page = None

    def close():
        if current is not None:
            current["text"] = join_paragraphs(body)

    for page in pdf.pages:
        for ln in body_lines(page):
            m = CLAUSE_HEADING.match(ln["text"])
            is_heading = (
                m
                and ln["bold"] >= 0.5
                and ln["x0"] < HEADING_MAX_X0
                and ln["size"] >= 9
                and not TOC_ENTRY.search(ln["text"])  # índice: "4 Contexto de la organización 3"
            )
            if is_heading:
                code, title = m.group(1), m.group(2)
                top = int(code.split(".")[0])
                if top == 4 and "." not in code:
                    in_scope = True
                if top >= 11 and "." not in code:
                    close()
                    current = None
                    in_scope = False
                    continue
                if in_scope:
                    close()
                    depth = code.count(".")
                    current = {
                        "code": code,
                        "title": clean_spaces(title),
                        "kind": "section" if depth == 0 else "clause",
                        "parentCode": None if depth == 0 else code.rsplit(".", 1)[0],
                        "text": "",
                    }
                    clauses.append(current)
                    body = []
                    continue
            if ln["text"].startswith("Apéndice A") or ln["text"].startswith("Anexo A"):
                annex_page = annex_page or ln["page"]
            if in_scope and current is not None:
                # Continuación de un título largo (negrita, justo tras el encabezado).
                if not body and ln["bold"] >= 0.5 and not ln["text"].startswith("Nota"):
                    current["title"] = clean_spaces(current["title"] + " " + ln["text"])
                else:
                    body.append(ln["text"])
    close()

    # Anexo A, Tabla 1.
    controls: list[dict] = []
    themes: list[dict] = []
    start = (annex_page or 1) - 1
    for page in pdf.pages[start:]:
        for ln in body_lines(page):
            tm = re.match(r"^([5-8])\s+(Controles\s.*)$", ln["text"])
            if tm and ln["bold"] >= 0.5 and not any(t["code"] == tm.group(1) for t in themes):
                themes.append({"code": tm.group(1), "title": clean_spaces(tm.group(2))})
        for table in page.extract_tables():
            for row in table:
                cells = [(c or "").strip() for c in row]
                if not any(cells):
                    continue
                first = cells[0]
                if re.match(r"^([5-8])\s+Controles", first):
                    continue
                cm = re.match(r"^([5-8]\.\d{1,2})$", clean_spaces(first))
                if cm and len(cells) >= 3:
                    text = cells[2]
                    text = re.sub(r"^Control\s*\n?", "", text)
                    controls.append(
                        {
                            "code": cm.group(1),
                            "theme": cm.group(1).split(".")[0],
                            "title": clean_spaces(cells[1]),
                            "text": join_paragraphs(text.split("\n")),
                        }
                    )
                elif not first and controls and len(cells) >= 3:
                    # Fila partida entre páginas.
                    if cells[1]:
                        controls[-1]["title"] = clean_spaces(controls[-1]["title"] + " " + cells[1])
                    if cells[2]:
                        controls[-1]["text"] = join_paragraphs(
                            controls[-1]["text"].split("\n") + cells[2].split("\n")
                        )

    return {"clauses": clauses, "themes": themes, "controls": controls, "pages": len(pdf.pages)}


# ------------------------------------------------------------------- 27002

CONTROL_HEADING = re.compile(r"^([5-8]\.\d{1,2})\s+(\S.*)$")
THEME_HEADING = re.compile(r"^([5-8])\s+(Controles\s.*)$")


def parse_attribute_table(table) -> dict | None:
    rows = table.extract()
    if not rows or len(rows) < 2:
        return None
    header = clean_spaces(" ".join(c or "" for c in rows[0]))
    if "Tipo de" not in header:
        return None
    values = rows[1]
    if len(values) != 5:
        return None
    attrs = {}
    for dim, cell in zip(ATTRIBUTE_DIMENSIONS, values):
        joined = re.sub(r"\s+", "", cell or "")
        attrs[dim] = ["#" + v for v in joined.split("#") if v]
    return attrs


def extract_27002(path: str) -> dict:
    pdf = pdfplumber.open(path)
    controls: list[dict] = []
    themes: list[dict] = []
    current = None
    section = None
    buffers: dict[str, list[str]] = {}
    in_scope = False
    title_open = False
    pending_attrs = None

    def close():
        if current is not None:
            for key, lines in buffers.items():
                current[key] = join_paragraphs(lines)

    for page in pdf.pages:
        tables = []
        for t in page.find_tables():
            parsed = parse_attribute_table(t)
            if parsed is not None:
                tables.append((t.bbox, parsed))
        bboxes = [b for b, _ in tables]
        attr_iter = iter(sorted(tables, key=lambda x: x[0][1]))
        for ln in body_lines(page, bboxes):
            text = ln["text"]
            # Título largo que continúa en la línea siguiente (sangría francesa).
            if title_open and current is not None and section is None:
                if ln["bold"] >= 0.5 and not text.startswith("Tipo de") and clean_spaces(text) not in SECTION_LABELS:
                    current["title"] = clean_spaces(current["title"] + " " + text)
                    continue
                title_open = False
            if in_scope and ln["bold"] >= 0.5 and (
                re.match(r"^(Apéndice|Anexo|Bibliografía)\b", text)
                or (ln["size"] >= 11 and re.match(r"^(9|1\d)\s", text))
            ):
                close()
                current = None
                in_scope = False
                break
            if ln["bold"] >= 0.5 and ln["x0"] < HEADING_MAX_X0:
                tm = THEME_HEADING.match(text)
                if tm and ln["size"] >= 11:
                    if in_scope or tm.group(1) == "5":
                        in_scope = True
                        close()
                        current = None
                        themes.append({"code": tm.group(1), "title": clean_spaces(tm.group(2))})
                        continue
                cm = CONTROL_HEADING.match(text) if in_scope else None
                if cm and ln["size"] >= 9:
                    close()
                    current = {
                        "code": cm.group(1),
                        "theme": cm.group(1).split(".")[0],
                        "title": clean_spaces(cm.group(2)),
                        "attributes": None,
                        "control": "",
                        "purpose": "",
                        "guidance": "",
                        "otherInfo": "",
                    }
                    controls.append(current)
                    buffers = {"control": [], "purpose": [], "guidance": [], "otherInfo": []}
                    section = None
                    title_open = True
                    continue
                label = SECTION_LABELS.get(clean_spaces(text))
                if label and current is not None:
                    section = label
                    title_open = False
                    continue
            if current is None or not in_scope:
                continue
            title_open = False
            if section is not None:
                buffers[section].append(text)
        # Asigna la(s) tabla(s) de atributos de la página a los controles abiertos sin atributos.
        for _bbox, attrs in attr_iter:
            target = next((c for c in reversed(controls) if c["attributes"] is None), None)
            if target is not None:
                target["attributes"] = attrs
        if not in_scope and controls:
            break
    close()
    return {"themes": themes, "controls": controls, "pages": len(pdf.pages)}


# -------------------------------------------------------------------- main


def write_json(path: str, data) -> None:
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
        f.write("\n")
    print(f"  escrito {os.path.relpath(path, ROOT)}")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--out", default=OUT_DIR)
    args = parser.parse_args()

    p1, p2 = find_pdf("27001"), find_pdf("27002")
    src1 = {"file": os.path.basename(p1), "sha256": sha256(p1)}
    src2 = {"file": os.path.basename(p2), "sha256": sha256(p2)}

    print(f"Extrayendo {src1['file']}…")
    n1 = extract_27001(p1)
    print(f"Extrayendo {src2['file']}…")
    n2 = extract_27002(p2)

    os.makedirs(args.out, exist_ok=True)
    meta = {"generator": "scripts/extract-normas.py", "version": "PROY-2022"}
    write_json(
        os.path.join(args.out, "nmx-27001.full.json"),
        {**meta, "framework": "NMX-I-27001-NYCE", "source": {**src1, "pages": n1["pages"]},
         "clauses": n1["clauses"], "themes": n1["themes"], "controls": n1["controls"]},
    )
    write_json(
        os.path.join(args.out, "nmx-27002.full.json"),
        {**meta, "framework": "NMX-I-27002-NYCE", "source": {**src2, "pages": n2["pages"]},
         "themes": n2["themes"], "controls": n2["controls"]},
    )

    titles2 = {c["code"]: c["title"] for c in n2["controls"]}
    index = {
        **meta,
        "note": "Índice público: solo códigos y títulos (D-04). El texto completo está en *.full.json, fuera de git.",
        "sources": {"27001": src1, "27002": src2},
        "clauses": [{k: c[k] for k in ("code", "title", "kind", "parentCode")} for c in n1["clauses"]],
        "themes": n1["themes"],
        "controls": [
            {"code": c["code"], "theme": c["theme"], "title": c["title"], "title27002": titles2.get(c["code"])}
            for c in n1["controls"]
        ],
    }
    write_json(os.path.join(args.out, "nmx-index.json"), index)

    print(
        f"Cláusulas: {len(n1['clauses'])} · controles 27001: {len(n1['controls'])} · "
        f"controles 27002: {len(n2['controls'])}"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
