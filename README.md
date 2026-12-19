# Odette – Légendes de l’album

Françoise writes the final caption for each of the 48 album photos.

The page shows only the year. The caption box starts with the place / WO note already collected.

## Live site

**https://mandmeier.github.io/odette-caption/**

Saves go to the Google Sheet **Odette captions (Responses)**.

## Refresh the site

```bash
uv run python scripts/export_caption_site.py
# copy caption/ to the odette-caption repo and push main
```

## Bring captions home

Download **Odette captions (Responses)** as CSV, then:

```bash
uv run python scripts/import_caption_responses.py path/to/responses.csv
```
