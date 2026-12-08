#!/usr/bin/env bash
set -euo pipefail

NEW_ISO="$(date '+%Y-%m-%d')"
NEW_HUMAN="$(date '+%B %-d, %Y')"

git grep -lzE 'Last updated [A-Z][a-z]+ [0-9]{1,2}, [0-9]{4}' -- '*.html' |
while IFS= read -r -d '' file; do
    sed -i -E \
        -e "s|datetime=\"[0-9]{4}-[0-9]{2}-[0-9]{2}\"|datetime=\"${NEW_ISO}\"|g" \
        -e "s|Last updated [A-Z][a-z]+ [0-9]{1,2}, [0-9]{4}|Last updated ${NEW_HUMAN}|g" \
        "$file"
    echo "Updated $file"
done

if [ -f sitemap.xml ]; then
    sed -i -E "s|<lastmod>[0-9]{4}-[0-9]{2}-[0-9]{2}</lastmod>|<lastmod>${NEW_ISO}</lastmod>|g" sitemap.xml
    echo "Updated sitemap.xml"
fi
