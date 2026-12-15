#!/usr/bin/env bash
# vps-desk.sh: put the name desk on the public host, as its own user, with no key.
#
#   agent/deploy/vps-desk.sh            copy the code, install, (re)start the two services, set up the web site
#   agent/deploy/vps-desk.sh <branch>   the same, from that branch or commit; default next (DESK_REF also works)
#
# The code comes from the named branch as committed, never from the checked-out working tree, so another branch being
# checked out on this machine does not change what is deployed. Before anything is copied the script stops if:
#   - the branch differs from the same branch on origin (pull or push first);
#   - its package.json or pnpm-lock.yaml differ from this tree's, because node_modules is copied from this tree.
# On the host it first saves the running code to /home/marketspace/app-before-<UTC>.tgz, and afterwards writes the
# commit it deployed to /home/marketspace/app/DEPLOYED. DESK_CHECK=1 runs only the checks and says what it would deploy.
# DESK_ROOT is the repo whose refs and node_modules are used (default: the one this script sits in). To run this version
# while another branch is checked out:  git show next:agent/deploy/vps-desk.sh > /tmp/vps-desk.sh &&
#   DESK_ROOT=~/agenticplace bash /tmp/vps-desk.sh next
#
# What runs there: agent/src/server.ts with NO_SALES=1 beside test/run/fakes/readonly-signerd.mjs, a stand-in signer
# that holds no key and refuses every request to sign. So the host answers quotes, name search, the escrow's payment
# steps, sign-in and ENS lookups, and sells nothing. agent-8004's key never leaves the vault on the operator's machine.
# The services run as the user `marketspace`, at low priority and with a memory cap, apart from everything else on
# the host. Apache proxies https://$HOST_NAME to 127.0.0.1:$PORT.
set -euo pipefail
ROOT=${DESK_ROOT:-$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)}; cd "$ROOT"
VPS=${DESK_VPS:-root@168.231.126.58} HOST_NAME=${DESK_HOST:-agents.agenticplace.pythai.net} PORT=${DESK_PORT:-8402}
SSH=(ssh -o ControlMaster=auto -o "ControlPath=/tmp/cm-desk-%r@%h:%p" -o ControlPersist=120 -o ConnectTimeout=15 -o BatchMode=yes)
REF=${1:-${DESK_REF:-next}}
COMMIT=$(git rev-parse --verify --quiet "$REF^{commit}") || { echo "no branch or commit named $REF" >&2; exit 1; }
SHORT=$(git rev-parse --short "$COMMIT")
if git show-ref --verify --quiet "refs/heads/$REF"; then
  git fetch -q origin "$REF" || { echo "could not fetch $REF from origin; deploy a pushed branch" >&2; exit 1; }
  THERE=$(git rev-parse "refs/remotes/origin/$REF")
  [[ $THERE == "$COMMIT" ]] || { echo "$REF here ($SHORT) is not $REF on origin ($(git rev-parse --short "$THERE")): pull or push first" >&2; exit 1; }
fi
for f in agent/package.json agent/pnpm-lock.yaml; do
  git cat-file -e "$COMMIT:$f" 2>/dev/null || continue
  git show "$COMMIT:$f" | cmp -s - "$f" || { echo "$f in $REF differs from this tree's, and node_modules is copied from this tree: install $REF's dependencies first" >&2; exit 1; }
done
[[ ${DESK_CHECK:-} == 1 ]] && { echo "# checks passed: would deploy $REF at $SHORT to $HOST_NAME"; exit 0; }
STAMP=$(date -u +%Y%m%dT%H%M%SZ)
echo "# code: agent/ and the stand-in signer from $REF ($SHORT)"
"${SSH[@]}" "$VPS" 'id marketspace >/dev/null 2>&1 || useradd --system --create-home --home-dir /home/marketspace --shell /usr/sbin/nologin marketspace; install -d -o marketspace -g marketspace -m 750 /home/marketspace/app /home/marketspace/state'
"${SSH[@]}" "$VPS" "cd /home/marketspace && tar -czf app-before-$STAMP.tgz --exclude=app/agent/node_modules app"
echo "# saved the running code on the host: /home/marketspace/app-before-$STAMP.tgz"
git archive "$COMMIT" agent test/run/fakes/readonly-signerd.mjs | "${SSH[@]}" "$VPS" 'tar -x -C /home/marketspace/app && chown -R marketspace:marketspace /home/marketspace/app'
echo "$COMMIT $REF $STAMP" | "${SSH[@]}" "$VPS" 'cat > /home/marketspace/app/DEPLOYED && chown marketspace:marketspace /home/marketspace/app/DEPLOYED'
echo "# dependencies: copied from this machine (the host has one busy core; nothing is built there)"
rsync -a --delete --rsync-path="nice -n 19 ionice -c3 rsync" -e "${SSH[*]}" agent/node_modules/ "$VPS:/home/marketspace/app/agent/node_modules/"
"${SSH[@]}" "$VPS" HOST_NAME="$HOST_NAME" PORT="$PORT" bash -s <<'REMOTE'
set -euo pipefail
A=/home/marketspace/app/agent
chown -R marketspace:marketspace $A/node_modules
# the host's own settings: the x402 name offer is listed but not on sale here (NO_SALES)
node -e '
const fs=require("fs"),m=JSON.parse(fs.readFileSync(process.argv[1]+"/market.json","utf8"));
for (const o of m.names.offers) if (!o.escrow) { o.enabled=false; o.note="Not sold from this host: it holds no key. Names under "+o.parent+" are sold by the agent itself."; }
fs.writeFileSync(process.argv[1]+"/market.vps.json",JSON.stringify(m,null,2));' $A
chown marketspace:marketspace $A/market.vps.json
E=/etc/marketspace-desk.env
if [[ ! -f $E ]]; then umask 077; printf 'LOGIN333_SECRET=%s\n' "$(head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')" > $E; fi
chmod 600 $E
cat > /etc/systemd/system/marketspace-signer.service <<U
[Unit]
Description=Marketspace desk: stand-in signer (holds no key, refuses to sign)
[Service]
User=marketspace
RuntimeDirectory=marketspace
RuntimeDirectoryPreserve=yes
ExecStart=/usr/bin/node /home/marketspace/app/test/run/fakes/readonly-signerd.mjs /run/marketspace/h.sock
Restart=always
RestartSec=5
Nice=15
MemoryMax=120M
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=read-only
PrivateTmp=yes
[Install]
WantedBy=multi-user.target
U
cat > /etc/systemd/system/marketspace-desk.service <<U
[Unit]
Description=Marketspace name desk (quotes, name search, escrow steps, sign-in; sells nothing)
After=marketspace-signer.service network-online.target
Requires=marketspace-signer.service
[Service]
User=marketspace
WorkingDirectory=$A
EnvironmentFile=$E
Environment=NO_SALES=1 PORT=$PORT ADMIN_PORT=$((PORT+1)) PUBLIC_URL=https://$HOST_NAME
Environment=SIGNERD_SOCKET=/run/marketspace/h.sock SIGND_SOCKET=/run/marketspace/none.sock
Environment=AGENT_MARKET=$A/market.vps.json NAME_ORDERS=/home/marketspace/state/name-orders.jsonl FREE_NAMES_BOOK=/home/marketspace/state/free-names.json
Environment=LOGIN333_ORIGINS=https://agenticplace.pythai.net
ExecStart=/usr/bin/node --import tsx src/server.ts
Restart=always
RestartSec=10
Nice=10
CPUWeight=20
MemoryMax=500M
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=read-only
ReadWritePaths=/home/marketspace/state
PrivateTmp=yes
[Install]
WantedBy=multi-user.target
U
systemctl daemon-reload
systemctl enable --now marketspace-signer.service >/dev/null 2>&1
systemctl restart marketspace-desk.service; systemctl enable marketspace-desk.service >/dev/null 2>&1
for i in $(seq 1 60); do curl -s -o /dev/null -m 3 http://127.0.0.1:$PORT/names && break; sleep 2; done
echo "desk: $(systemctl is-active marketspace-desk.service), /names answers $(curl -s -o /dev/null -m 10 -w '%{http_code}' http://127.0.0.1:$PORT/names)"
# the web site: http first; certbot adds the https site once the name resolves here
V=/etc/apache2/sites-available/$HOST_NAME.conf
if [[ ! -f $V ]]; then
cat > $V <<C
<VirtualHost *:80>
    ServerName $HOST_NAME
    ProxyPreserveHost On
    ProxyTimeout 60
    ProxyPass /.well-known/acme-challenge/ !
    ProxyPass        / http://127.0.0.1:$PORT/
    ProxyPassReverse / http://127.0.0.1:$PORT/
</VirtualHost>
C
a2ensite -q "$HOST_NAME.conf"; apache2ctl configtest 2>&1 | tail -1; systemctl reload apache2
fi
if [[ ! -f /etc/apache2/sites-available/$HOST_NAME-le-ssl.conf ]]; then
  # Let's Encrypt looks the name up itself; this host's own resolver may still hold the old "no such name" answer
  certbot --apache -d "$HOST_NAME" --non-interactive --agree-tos --register-unsafely-without-email --redirect 2>&1 | tail -3 || echo "certbot did not finish: run this script again once DNS has spread"
fi
REMOTE
echo "# check from outside"
curl -s -m 30 -o /dev/null -w "https://$HOST_NAME/names -> %{http_code} in %{time_total}s\n" "https://$HOST_NAME/names" || true
echo "# deployed $REF at $SHORT; it can answer 503 for a few minutes while it starts"
