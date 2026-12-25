#!/usr/bin/env bash
# How many poem slips have been tied under the sacred tree: counts the page's /visit?e=tie lines in the web server's
# log since the last run and keeps the total in ties.json beside the releases, which the site serves at /ties.json. A
# number is all that is kept. GATEWAY names the web server's container. deploy.sh installs this with sakura-ties.timer
# (every ten minutes).
set -euo pipefail
SITE=${SITE:-/srv/sites/sakura-fantasy}
STATE=${STATE_DIRECTORY:-/var/lib/sakura-ties}
until=$(( $(date +%s) - 2 ))
since=$(cat "$STATE/since" 2>/dev/null || echo "$until")
total=$(cat "$STATE/total" 2>/dev/null || echo 0)
docker inspect "${GATEWAY:?}" >/dev/null # not there: the next run counts from the same moment
# the log has no addresses. Many ties from one kind of browser in one country within ten minutes are a machine, or a
# crowd: a dozen of them count, and two hundred in all
new=$(docker logs --since "$since" --until "$until" "$GATEWAY" 2>&1 | grep -F 'http.log.access.sakura-fantasy' | grep -F '"/visit?e=tie"' | grep -F '"method":"POST"' | grep -iEv 'bot|crawl|spider|curl|wget|python|headless' | awk '
  { ua = c = ""
    if (match($0, /"User-Agent":\["[^"]*"/)) ua = substr($0, RSTART, RLENGTH)
    if (match($0, /"Cf-Ipcountry":\["[^"]*"/)) c = substr($0, RSTART, RLENGTH)
    if (seen[ua c]++ < 12) n++ }
  END { print (n > 200 ? 200 : n + 0) }' || true)
total=$(( total + ${new:-0} ))
echo "$total" > "$STATE/total.next" && mv "$STATE/total.next" "$STATE/total"
echo "$until" > "$STATE/since"
if [ "${new:-0}" -gt 0 ] || [ ! -e "$SITE/ties.json" ]; then
  echo "{\"n\":$total}" > "$SITE/ties.json.next"
  chmod 644 "$SITE/ties.json.next"
  mv "$SITE/ties.json.next" "$SITE/ties.json"
fi
