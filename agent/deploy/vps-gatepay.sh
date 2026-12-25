#!/usr/bin/env bash
# vps-gatepay.sh: put the mindx.eth desk (src/gatepay.ts) on the public host, as its own user, and keep it running.
#
#   agent/deploy/vps-gatepay.sh            copy the desk, make the float wallet if there is none, (re)start, add the web path
#   agent/deploy/vps-gatepay.sh status     what is running there, the float wallet's address, the last log lines
#
# The float wallet's key is made ON the host, the first time, into /etc/gatepay/float.key (owner gatepay, mode 0400).
# It is never printed, never copied here and never in a repository: this script only ever shows the address. Send that
# address a little ETH on Ethereum; it needs nothing else and has no right over mindx.eth.
# The desk uses the Node and the modules the name desk already has on the host (/home/marketspace/app/agent). It runs
# as the user `gatepay`, restarts by itself, starts at boot, and is reached at https://$HOST_NAME/gatepay/.
set -euo pipefail
ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd); cd "$ROOT/agent"
VPS=${DESK_VPS:-root@168.231.126.58} HOST_NAME=${DESK_HOST:-agents.agenticplace.pythai.net} PORT=${GATEPAY_PORT:-8412}
SSH=(ssh -o ConnectTimeout=15 -o BatchMode=yes)
if [[ ${1:-} == status ]]; then
  "${SSH[@]}" "$VPS" "systemctl is-active gatepay; systemctl is-enabled gatepay; curl -s -m 10 http://127.0.0.1:$PORT/ | head -c 900; echo; journalctl -u gatepay -n 8 --no-pager | cut -c1-200"; exit
fi
node_modules/.bin/tsc --noEmit -p . 2>&1 | grep gatepay && { echo "the desk does not type-check"; exit 1; } || true
"${SSH[@]}" "$VPS" 'id gatepay >/dev/null 2>&1 || useradd --system --home-dir /var/lib/gatepay --shell /usr/sbin/nologin -G marketspace gatepay; install -d -o gatepay -g gatepay -m 750 /var/lib/gatepay /var/lib/gatepay/app /var/lib/gatepay/app/src /var/lib/gatepay/state; install -d -o root -g gatepay -m 750 /etc/gatepay'
scp -q -o BatchMode=yes src/gatepay.ts "$VPS:/var/lib/gatepay/app/src/gatepay.ts"; scp -q -o BatchMode=yes gatepay.json "$VPS:/var/lib/gatepay/app/gatepay.json"
"${SSH[@]}" "$VPS" HOST_NAME="$HOST_NAME" PORT="$PORT" bash -s <<'REMOTE'
set -euo pipefail
A=/var/lib/gatepay/app M=/home/marketspace/app/agent/node_modules
ln -sfn $M $A/node_modules; printf '{"type":"module"}\n' > $A/package.json; chown -R gatepay:gatepay $A
sudo -u gatepay test -r $M/viem/package.json || { echo "the gatepay user cannot read $M: check the marketspace group and the folder's mode"; exit 1; }
umask 077
# the key: made here once, by Node's own random source, and only its address is shown
if [[ ! -s /etc/gatepay/float.key ]]; then
  (cd $A && node -e 'const {generatePrivateKey}=require("viem/accounts");require("fs").writeFileSync("/etc/gatepay/float.key",generatePrivateKey(),{mode:0o400})')
  chown gatepay:gatepay /etc/gatepay/float.key; chmod 400 /etc/gatepay/float.key; echo "a new float wallet was made"
fi
[[ -s /etc/gatepay/env ]] || printf 'GATEPAY_SECRET=%s\n' "$(head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')" > /etc/gatepay/env
chown root:gatepay /etc/gatepay/env; chmod 640 /etc/gatepay/env
cat > /etc/systemd/system/gatepay.service <<U
[Unit]
Description=gatepay: the mindx.eth desk (paid on Base, minted on Ethereum by a float wallet)
After=network-online.target
Wants=network-online.target
[Service]
User=gatepay
WorkingDirectory=$A
EnvironmentFile=/etc/gatepay/env
Environment=GATEPAY_KEY_FILE=/etc/gatepay/float.key GATEPAY_PORT=$PORT GATEPAY_BIND=127.0.0.1 GATEPAY_BOOK=/var/lib/gatepay/state/orders.jsonl GATEPAY_CONFIG=$A/gatepay.json
ExecStart=/usr/bin/node --import tsx $A/src/gatepay.ts
Restart=always
RestartSec=5
Nice=10
MemoryMax=250M
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=read-only
ReadWritePaths=/var/lib/gatepay/state
PrivateTmp=yes
[Install]
WantedBy=multi-user.target
U
systemctl daemon-reload; systemctl enable -q gatepay; systemctl restart gatepay
# the web path: /gatepay/ on the desk's existing host, added once
V=/etc/apache2/sites-available/$HOST_NAME-le-ssl.conf
if [[ -f $V ]] && ! grep -q "gatepay" $V; then
  cp $V $V.bak.gatepay.$(date +%s)
  # before the catch-all "ProxyPass /": Apache takes the first rule that matches
  sed -i "0,/^\\s*ProxyPass\\s\\+\\/ /s||    # gatepay: the mindx.eth desk\n    ProxyPass /gatepay/ http://127.0.0.1:$PORT/\n    ProxyPassReverse /gatepay/ http://127.0.0.1:$PORT/\n&|" $V
  grep -q "ProxyPass /gatepay/" $V || { echo "the web path was not added: $V has no catch-all ProxyPass line"; cp $V.bak.gatepay.* $V 2>/dev/null; }
  apache2ctl configtest && systemctl reload apache2
fi
sleep 3; systemctl is-active gatepay
echo "float wallet: $(curl -s -m 10 http://127.0.0.1:$PORT/ | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const j=JSON.parse(s);console.log(j.float.address, j.float.eth, "ETH; selling:", j.selling, j.reason||"")}catch{console.log("no answer yet")}})')"
REMOTE
echo "public: https://$HOST_NAME/gatepay/"
