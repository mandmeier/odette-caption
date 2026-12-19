# Les 100 premières années d’Odette

The caption desk for the restored album photos. Date, caption, and photo order can all be edited. Every change is saved immediately.

## Live site

**https://mandmeier.github.io/odette-caption/**

Work happens one person at a time. The next person who opens the page sees the latest saved dates, captions, and order.

Saves go to the Google Sheet **Odette captions (Responses)**, on the **Album** tab. The next visit loads that shared state.

## Refresh the site

```bash
uv run python scripts/export_caption_site.py
# copy caption/ to the odette-caption repo and push main
```

## Bring captions home

```bash
uv run python scripts/import_caption_responses.py
```

A CSV export of the **Album** tab also works:

```bash
uv run python scripts/import_caption_responses.py path/to/album.csv
```
