#!/usr/bin/env python3
"""Rebuilds the card data the duel and the deck builder read, from YGOPRODeck (names and stats only: facts. Card pictures are
loaded while you play and never stored here):
  data/vanilla.json   every plain Normal / Normal Tuner Monster (id, name, level, ATK, DEF, type, attribute): playable with no scripting
  data/allcards.json  every card that exists as [id, name, code]: the builder lists them all, greyed out when the duel cannot play them yet
                      code: n Normal Monster, e effect monster, f Fusion, s Synchro, x Xyz, l Link, p Pendulum, r Ritual, S Spell, T Trap
  data/sets.json      the sets we are completing, as {code: {name, ids}} (add a set to SETS to track it)
Run it when new cards come out:  python3 tools/update-vanilla.py"""
import json, pathlib, subprocess

SETS = {"LOB": "Legend of Blue Eyes White Dragon", "MRD": "Metal Raiders", "MRL": "Magic Ruler"}

raw = subprocess.run(["curl", "-s", "-A", "CardBinder/2.0 (Android)", "https://db.ygoprodeck.com/api/v7/cardinfo.php"], capture_output=True, check=True).stdout
cards = json.loads(raw)["data"]
here = pathlib.Path(__file__).resolve().parent.parent / "data"

def code(c):
    t = c["type"]
    if t in ("Spell Card",): return "S"
    if t in ("Trap Card",): return "T"
    if t in ("Skill Card", "Token"): return None
    if "Fusion" in t: return "f"
    if "Synchro" in t: return "s"
    if "XYZ" in t: return "x"
    if "Link" in t: return "l"
    if "Ritual" in t: return "r"
    if "Pendulum" in t: return "p"
    if t in ("Normal Monster", "Normal Tuner Monster"): return "n"
    return "e"

def dump(rows):
    return "[\n" + ",\n".join(json.dumps(r, ensure_ascii=False, separators=(",", ":")) for r in rows) + "\n]\n"

van = [[c["id"], c["name"], c["level"], c["atk"], c["def"], c["race"], c["attribute"]]
       for c in cards if c["type"] in ("Normal Monster", "Normal Tuner Monster") and c.get("atk") is not None and c.get("def") is not None and c.get("level")]
van.sort(key=lambda r: r[1].lower())
(here / "vanilla.json").write_text(dump(van), encoding="utf-8")

allc = sorted(([c["id"], c["name"], code(c)] for c in cards if code(c)), key=lambda r: r[1].lower())
(here / "allcards.json").write_text(dump(allc), encoding="utf-8")

sets = {}
for k, name in SETS.items():
    ids = sorted({c["id"] for c in cards for cs in c.get("card_sets", []) if cs["set_name"] == name})
    sets[k] = {"name": name, "ids": ids}
(here / "sets.json").write_text(json.dumps(sets, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
print(len(van), "plain monsters,", len(allc), "cards in all,", {k: len(v["ids"]) for k, v in sets.items()}, "set cards")
