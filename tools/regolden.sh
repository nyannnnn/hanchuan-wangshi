#!/bin/sh
# Rewrites the golden hashes in tests/s15sim.test.ts after an intentional sim change (S20 changes the sim on purpose).
cd "$(dirname "$0")/.." || exit 1
out=$(npx vitest run tests/s15sim.test.ts 2>&1)
got=$(echo "$out" | grep -E '^\+ +"[0-9]+:[0-9a-f]+"' | sed -E 's/^\+ +"([^"]+)",?/\1/')
[ -z "$got" ] && { echo "no change"; exit 0; }
list=$(echo "$got" | sed "s/.*/'&'/" | paste -sd, - | sed 's/,/, /g')
sed -i -E "s/^const GOLDEN: string\[\] = \[.*\];/const GOLDEN: string[] = [$list];/" tests/s15sim.test.ts
echo "golden: $list"
