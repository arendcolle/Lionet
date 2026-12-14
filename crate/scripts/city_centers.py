"""Rebuild the map's city-level lookup from the app's city list and USGS GNIS.

Run from crate with the original FN us_cities.csv and the USGS GNIS
PopulatedPlaces_National_Text.zip as arguments. Source reference:
https://prd-tnm.s3.amazonaws.com/StagedProducts/GeographicNames/Topical/PopulatedPlaces_National_Text.zip
"""
import csv
import io
import json
import sys
import zipfile
from collections import defaultdict
from pathlib import Path


def city_key(name, state):
    return name.casefold(), state


def county(name):
    return name.casefold().replace("st. ", "saint ").replace("'", "").replace(" (city)", " city")


def build(source, archive):
    groups = defaultdict(list)
    states = {}
    with open(source, encoding="utf-8-sig") as data:
        for row in csv.DictReader(data):
            state = row["STATE_CODE"]
            states[row["STATE_NAME"]] = state
            groups[city_key(row["CITY"], state)].append(row)

    places = defaultdict(list)
    with zipfile.ZipFile(archive) as z, z.open("Text/PopulatedPlaces_National.txt") as data:
        for p in csv.DictReader(io.TextIOWrapper(data, encoding="utf-8-sig"), delimiter="|"):
            key = city_key(p["feature_name"], states.get(p["state_name"]))
            if key == ("young america (historical)", "MN"):
                key = ("young america", "MN")
            if key not in groups or len(groups[key]) == 1:
                continue
            lat, lon = float(p["prim_lat_dec"]), float(p["prim_long_dec"])
            if not (0 < lat <= 90 and -180 <= lon <= 180 and lon):
                continue
            counties = {county(r["COUNTY"]) for r in groups[key]}
            county_name = county(p["county_name"])
            if county_name in counties or county_name.removesuffix(" city") in counties:
                places[key].append((lat, lon))
    return groups, places


def canonical_rows(groups, places):
    for key, rows in groups.items():
        old = [(float(r["LATITUDE"]), float(r["LONGITUDE"])) for r in rows]
        if len(rows) > 1:
            if len(places[key]) != 1:
                raise ValueError(f"Review ambiguous GNIS match for {key}")
            lat, lon = places[key][0]
        else:
            lat, lon = old[0]
        record = dict(city=rows[0]["CITY"], state=key[1], latitude=lat, longitude=lon)
        # Older local searches and network joins can still contain these points.
        if len(rows) > 1:
            record["former"] = old
        yield record


if __name__ == "__main__":
    rows = list(canonical_rows(*build(*sys.argv[1:])))
    Path("public/cities.json").write_text(json.dumps(rows, separators=(",", ":")) + "\n")
