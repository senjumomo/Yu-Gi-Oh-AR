#!/usr/bin/env python3
"""Rebuilds data/vanilla.json: every plain Normal Monster from YGOPRODeck (id, name, level, ATK, DEF, type, attribute).
Names and stats only (facts); the card pictures are loaded from YGOPRODeck while you play and never stored here.
Run it when new Normal Monsters come out:  python3 tools/update-vanilla.py"""
import json, pathlib, subprocess
raw = subprocess.run(["curl", "-s", "-A", "CardBinder/2.0 (Android)", "https://db.ygoprodeck.com/api/v7/cardinfo.php?type=Normal%20Monster"], capture_output=True, check=True).stdout
rows = [[c["id"], c["name"], c["level"], c["atk"], c["def"], c["race"], c["attribute"]]
        for c in json.loads(raw)["data"] if c.get("atk") is not None and c.get("def") is not None and c.get("level")]
rows.sort(key=lambda r: r[1].lower())
out = "[\n" + ",\n".join(json.dumps(r, ensure_ascii=False, separators=(",", ":")) for r in rows) + "\n]\n"
(pathlib.Path(__file__).resolve().parent.parent / "data" / "vanilla.json").write_text(out)
print(len(rows), "Normal Monsters written")
