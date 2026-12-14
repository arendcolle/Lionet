"""Build the local location picker from Lionet's GeoNames cities15000.zip."""
import json
import sys
import zipfile
from pathlib import Path

with zipfile.ZipFile(sys.argv[1]) as source:
    cities = []
    for line in source.read('cities15000.txt').decode().splitlines():
        row = line.split('\t')
        name, country = row[1], row[8]
        if country == 'US' and name == 'New York City':
            name = 'New York'
        if country == 'BE':
            name = {'Gent': 'Ghent', 'Brugge': 'Bruges'}.get(name, name)
        cities.append([name, country, row[10] if country == 'US' else '',
                       float(row[4]), float(row[5]), int(row[14] or 0)])

# Largest place wins for duplicate names in the same country or US state.
cities.sort(key=lambda row: -row[-1])
target = Path(__file__).resolve().parents[1] / 'public' / 'map-cities.json'
target.write_text(json.dumps(cities, separators=(',', ':'), ensure_ascii=False), encoding='utf-8')
print(len(cities), target.stat().st_size)
