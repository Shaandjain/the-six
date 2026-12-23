#!/bin/zsh
# usage: overpass.sh <outfile> <query>   (retries with backoff; generic UA)
out="$1"; query="$2"
for api in "https://overpass-api.de/api/interpreter" "https://maps.mail.ru/osm/tools/overpass/api/interpreter" "https://overpass-api.de/api/interpreter"; do
  code=$(curl -s -m 100 -A "open-world-map-tool/0.1" --data-urlencode "data=$query" "$api" -o "$out.part" -w "%{http_code}")
  if [ "$code" = 200 ] && head -c 4000 "$out.part" | grep -q '"elements"'; then mv "$out.part" "$out"; echo "$(basename $out) ok $(stat -f%z "$out") bytes via $api"; exit 0; fi
  echo "$(basename $out) $code from $api, retrying"; sleep 4
done
rm -f "$out.part"; exit 1
