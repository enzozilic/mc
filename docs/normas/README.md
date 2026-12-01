# Normas de referencia

Coloca aquí los documentos fuente del catálogo normativo:

- `PROY-NMX-I-27001-NYCE-2022.pdf`: requisitos del SGSI (cláusulas 4–10 y Anexo A).
- `PROY-NMX-I-27002-NYCE-2022.pdf`: controles de seguridad de la información (propósito, guía y atributos).

El script busca `*NMX-I-27001-NYCE-2022*.pdf` y `*NMX-I-27002-NYCE-2022*.pdf` (admite sufijos como `_MCS`).

```bash
python3 -m venv .venv-normas
```

```bash
.venv-normas/bin/pip install -r scripts/requirements-normas.txt
```

```bash
.venv-normas/bin/python scripts/extract-normas.py
```

Genera en `packages/catalog/data/`: `nmx-27001.full.json` y `nmx-27002.full.json` (texto completo, fuera de git) y `nmx-index.json` (solo códigos y títulos, versionado). Luego `pnpm --filter @atalaya/catalog test` valida la extracción: 93 controles, numeración continua y títulos iguales entre 27001 y 27002 (salvo las divergencias revisadas, DECISIONS D-18).

**Derechos de autor:** el texto de las normas es material protegido. Los PDF nunca se versionan, y
los JSON con texto completo tampoco mientras el repositorio sea público (ver `docs/DECISIONS.md` D-04).
