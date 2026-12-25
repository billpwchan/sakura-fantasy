#!/usr/bin/env bash
# Build and release to a host whose Caddy serves the site straight from /srv/sites/sakura-fantasy: the build is sent
# into a new timestamped release, `current` is swapped to it atomically and older releases are removed. Caddy
# resolves `current` on every request, so nothing restarts.
# deploy/gateway.caddy is the site block. When FRAGMENT_INSTALLER is set and the block differs from the installed one,
# the host runs `$FRAGMENT_INSTALLER install sakura <block>`; the live host uses the shared gateway's
# install_gateway_site_fragment.sh, which validates the whole configuration, reloads it, and restores the previous
# block on failure. Without it, install the block in your Caddy by hand.
# The target comes from the environment or from deploy/target.local (not committed):
#   HOST=user@host   KEY=/path/to/ssh-key   SITE=https://your.host/ (checked after the release)
#   FRAGMENT_INSTALLER=/path/on/host/install_gateway_site_fragment.sh (optional)
#   GATEWAY=container of the web server on the host (optional; without it the tied slips are not counted)
# The host user needs passwordless sudo.
set -euo pipefail
cd "$(dirname "$0")/.."
[ -f deploy/target.local ] && . deploy/target.local
: "${HOST:?set HOST (user@host) in the environment or in deploy/target.local}"
: "${KEY:?set KEY (ssh key file) in the environment or in deploy/target.local}"
STAMP=$(date +%Y%m%d-%H%M%S)
NAME=sakura
R=/srv/sites/sakura-fantasy

npm run build
node scripts/press.mjs dist
PREV=$(ssh -i "$KEY" "$HOST" "sudo install -d -o root -g root -m 0755 $R/releases && (readlink -e $R/current || true)")
# Sent straight into the new release with the previous one as the basis: unchanged files (same content and mtime)
# become hard links into it and changed ones travel as deltas, so nothing is staged on the host.
rsync -rlptz --exclude='._*' --rsync-path="sudo rsync" ${PREV:+--link-dest="$PREV/"} -e "ssh -i $KEY" dist/ "$HOST:$R/releases/$STAMP/"
# The film of the year (pipeline/film/cut.mjs writes it to .cache/film; it is not in git) lies beside the releases: the
# videos first, then the times that point at them. Earlier cuts stay on the host, for whoever is watching one.
FILM=${FILM:-.cache/film}
if [ -f "$FILM/cut.json" ]; then
  CUT=$(sed -n 's/.*"v":"\([a-z0-9]*\)".*/\1/p' "$FILM/cut.json")
  ssh -i "$KEY" "$HOST" "sudo install -d -o root -g root -m 0755 $R/film"
  rsync -t --rsync-path="sudo rsync" -e "ssh -i $KEY" "$FILM"/{tall,wide}-*."$CUT".*mp4 "$HOST:$R/film/"
  rsync -t --rsync-path="sudo rsync" -e "ssh -i $KEY" "$FILM/cut.json" "$HOST:$R/film/"
  ssh -i "$KEY" "$HOST" "sudo chmod -R a+rX $R/film; ls $R/film | grep mp4 | grep -v '\.$CUT\.' | sed 's/^/earlier cut on the host: /' || true"
else
  echo "no film in $FILM: the host keeps the one it has, and without one phones get the live site"
fi
# the last night of the year (pipeline/film/bell-cut.mjs), a cut of its own
if [ -f "$FILM/bell.json" ]; then
  CUT=$(sed -n 's/.*"v":"\([a-z0-9]*\)".*/\1/p' "$FILM/bell.json")
  rsync -t --rsync-path="sudo rsync" -e "ssh -i $KEY" "$FILM"/*."$CUT".* "$HOST:$R/film/"
  rsync -t --rsync-path="sudo rsync" -e "ssh -i $KEY" "$FILM/bell.json" "$HOST:$R/film/"
  ssh -i "$KEY" "$HOST" "sudo chmod -R a+rX $R/film"
fi
rsync -z -e "ssh -i $KEY" deploy/gateway.caddy "$HOST:$NAME-site.caddy"
rsync -z -e "ssh -i $KEY" deploy/ties.sh "$HOST:$NAME-ties.sh"
ssh -i "$KEY" "$HOST" "STAMP=$STAMP NAME=$NAME R=$R FRAGMENT_INSTALLER=${FRAGMENT_INSTALLER:-} GATEWAY=${GATEWAY:-} bash -s" <<'REMOTE'
set -euo pipefail
sudo chmod -R a+rX "$R/releases/$STAMP"
# a rename is atomic, so no request finds `current` missing
sudo ln -sfn "releases/$STAMP" "$R/current.next"
sudo mv -T "$R/current.next" "$R/current"
for old in "$R"/releases/*; do
  [ "$(basename "$old")" = "$STAMP" ] || sudo rm -rf -- "$old"
done
if [ -n "$FRAGMENT_INSTALLER" ]; then
  installed=$("$FRAGMENT_INSTALLER" status "$NAME" 2>/dev/null | awk 'length($1) == 64 { print $1 }' || true)
  wanted=$(sha256sum < ~/"$NAME"-site.caddy | cut -d' ' -f1)
  [ "$wanted" = "$installed" ] || "$FRAGMENT_INSTALLER" install "$NAME" ~/"$NAME"-site.caddy
fi
rm -f ~/"$NAME"-site.caddy
# the count of tied slips, kept by a timer; the script goes in last, so that an install broken off is done again
if [ -n "$GATEWAY" ] && ! sudo cmp -s ~/"$NAME"-ties.sh /usr/local/bin/sakura-ties; then
  sudo tee /etc/systemd/system/sakura-ties.service >/dev/null <<UNIT
[Unit]
Description=Count the poem slips tied at Sakura Fantasy
[Service]
Type=oneshot
Environment=GATEWAY=$GATEWAY
ExecStart=/usr/local/bin/sakura-ties
StateDirectory=sakura-ties
Nice=19
IOSchedulingClass=idle
TimeoutStartSec=60
UNIT
  sudo tee /etc/systemd/system/sakura-ties.timer >/dev/null <<'UNIT'
[Unit]
Description=Count the poem slips tied at Sakura Fantasy, every ten minutes
[Timer]
OnCalendar=*:4/10
[Install]
WantedBy=timers.target
UNIT
  sudo systemctl daemon-reload
  sudo systemctl enable --now sakura-ties.timer
  sudo install -m 0755 ~/"$NAME"-ties.sh /usr/local/bin/sakura-ties
  sudo systemctl start sakura-ties.service || echo "the slips could not be counted yet: journalctl -u sakura-ties"
fi
rm -f ~/"$NAME"-ties.sh
echo "released $STAMP"
REMOTE
if [ -n "${SITE:-}" ]; then curl -fsS -o /dev/null -w "live %{http_code}\n" "$SITE"; fi
