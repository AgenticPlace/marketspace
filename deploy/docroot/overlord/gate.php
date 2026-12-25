<?php
/**
 * gate.php: hands an OVERLORD page's files to a recognised session, and to nobody else.
 *
 * The files live in private/ as *.php whose first line stops any direct request (404, nothing sent). This script is the
 * only way to them. It takes the session token the visitor got from the OVERLORD protocol sign-in (login333), asks the
 * agent server what that session is recognised as, and sends the file only to the one OVERLORD wallet, and only while ENS
 * says at that moment that bankon.eth is its name (it owns it, or it is its primary name). A rank is not enough. MASTERMIND ranks above OVERLORD and
 * comes with an NFT anyone can buy, so it does not open this gate. The decision is made here on the server from the agent
 * server's answer; nothing the browser says about itself is believed.
 * One exception, by the operator's word (2026-12-25): the wallet that holds mindx.eth, the OVERSEER, is sent the files of
 * the mindx.eth names launch (OVERSEER_FILES below), and no other file.
 *
 * It is served from /api/, the one folder where this host runs PHP. private/ stays in /overlord/, where the host answers
 * every .php request with 403: a second lock on the files, besides their first line.
 *
 *   POST /api/overlord-gate.php?f=<name>      body: token=<session token>
 *   200 the file · 401 no valid session · 403 not recognised · 404 unknown name · 502 the agent server did not answer
 *
 * Source: deploy/docroot/overlord/ in the AgenticPlace repository. Nothing is written, logged or stored.
 */
const RECOGNIZE = 'https://agents.agenticplace.pythai.net/login333/recognize';
const OVERLORD = ['bankon-owner', 'bankon-primary']; // the two rules in agent/recognition.json that are bankon.eth itself
// There is one OVERLORD, and this is the wallet (operator, 2026-12-13). bankon.eth's on-chain holder 0x5416…2A99 also matches
// 'bankon-owner', so a rule alone is not enough: the signed-in address must be this one too.
const OVERLORD_WALLET = '0x10f7ee226b16bea7f365dc1edef159fc1957d169';
// The OVERSEER of mindx.eth (operator, 2026-12-25): whoever holds mindx.eth at that moment, by the rule 'mindx-owner' at the
// rung 'overseer' on Ethereum. Holding is the rule, so no wallet is written here: move the name and the right moves with
// it. It opens the launch of mindx.eth's own names and the mindx.eth names page, and nothing else behind this gate.
// inft.json is in the list because the launch page reads both lists to draw itself; its transactions are bankon.eth's
// and every chain refuses them from another signer.
const OVERSEER = ['mindx-owner'];
const OVERSEER_FILES = ['launch.html', 'launch.js', 'deploy-core.js', 'mindx.json', 'inft.json', 'mindx.html', 'mindx.js'];
const FROM = __DIR__ . '/../overlord/private/';
const FILES = [
    'deploy.html'        => 'text/html; charset=utf-8',
    'deploy.js'          => 'text/javascript; charset=utf-8',
    'name-registry.json' => 'application/json; charset=utf-8',
    'bridge.html'        => 'text/html; charset=utf-8',
    'bridge.js'          => 'text/javascript; charset=utf-8',
    'bridge.json'        => 'application/json; charset=utf-8',
    'launch.html'        => 'text/html; charset=utf-8',
    'launch.js'          => 'text/javascript; charset=utf-8',
    'deploy-core.js'     => 'text/javascript; charset=utf-8',
    'inft.html'          => 'text/html; charset=utf-8',
    'inft.js'            => 'text/javascript; charset=utf-8',
    'inft.json'          => 'application/json; charset=utf-8',
    'inft-meta.js'       => 'text/javascript; charset=utf-8',
    'review.json'        => 'application/json; charset=utf-8',
    'source.html'        => 'text/html; charset=utf-8',
    'source.js'          => 'text/javascript; charset=utf-8',
    'source.json'        => 'application/json; charset=utf-8',
    'doc-view.js'        => 'text/javascript; charset=utf-8',
    'salt.html'          => 'text/html; charset=utf-8',
    'salt.js'            => 'text/javascript; charset=utf-8',
    'mindx.html'         => 'text/html; charset=utf-8',
    'mindx.js'           => 'text/javascript; charset=utf-8',
    'mindx.json'         => 'application/json; charset=utf-8',
    'mint.html'          => 'text/html; charset=utf-8',
    'mint.js'            => 'text/javascript; charset=utf-8',
    'mint-publish.js'    => 'text/javascript; charset=utf-8',
    'mint-x402.js'       => 'text/javascript; charset=utf-8',
    'mint-landing.js'    => 'text/javascript; charset=utf-8',
    'mint-oracle.js'     => 'text/javascript; charset=utf-8',
    'mint-ledger.js'     => 'text/javascript; charset=utf-8',
    'mint-submit.js'     => 'text/javascript; charset=utf-8',
    'mint-bind.js'       => 'text/javascript; charset=utf-8',
    'mint.json'          => 'application/json; charset=utf-8',
    'mint-records.json'  => 'application/json; charset=utf-8',
    'x402.html'          => 'text/html; charset=utf-8',
    'x402.js'            => 'text/javascript; charset=utf-8',
    'x402-kit.txt'       => 'text/plain; charset=utf-8',
    'handoff.md'         => 'text/plain; charset=utf-8',
    'handoff.json'       => 'application/json; charset=utf-8',
    'tv.html'            => 'text/html; charset=utf-8',
    'tv.js'              => 'text/javascript; charset=utf-8',
    'tv.mp4'             => 'video/mp4',
];

header('Cache-Control: no-store');
header('X-Robots-Tag: noindex, nofollow');
header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: DENY');
header('Cross-Origin-Resource-Policy: same-origin');

/** Is this answer of the agent server about bankon.eth? Every part must be there and of the right kind, or it is no. */
function is_overlord($j): bool {
    if (!is_array($j) || !is_string($j['address'] ?? null) || !preg_match('/^0x[0-9a-fA-F]{40}$/D', $j['address'])) return false;
    if (strtolower($j['address']) !== OVERLORD_WALLET) return false;
    if (!is_array($j['recognized'] ?? null)) return false;
    foreach ($j['recognized'] as $hit) {
        if (is_array($hit) && in_array($hit['id'] ?? null, OVERLORD, true) && ($hit['rung'] ?? null) === 'overlord' && ($hit['chain'] ?? null) === 1) return true;
    }
    return false;
}

/** Is this answer of the agent server about the wallet that holds mindx.eth now? */
function is_overseer($j): bool {
    if (!is_array($j) || !is_string($j['address'] ?? null) || !preg_match('/^0x[0-9a-fA-F]{40}$/D', $j['address'])) return false;
    if (!is_array($j['recognized'] ?? null)) return false;
    foreach ($j['recognized'] as $hit) {
        if (is_array($hit) && in_array($hit['id'] ?? null, OVERSEER, true) && ($hit['rung'] ?? null) === 'overseer' && ($hit['chain'] ?? null) === 1) return true;
    }
    return false;
}

function refuse(int $code, string $why): void {
    http_response_code($code);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['error' => $why]);
    exit;
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') refuse(405, 'POST only');
$f = $_GET['f'] ?? '';
if (!is_string($f) || !isset(FILES[$f])) refuse(404, 'no such file');
$token = $_POST['token'] ?? '';
if (!is_string($token) || !preg_match('/^[A-Za-z0-9._~+\/=-]{16,4096}$/', $token)) refuse(401, 'sign in');

$ch = curl_init(RECOGNIZE);
curl_setopt_array($ch, [
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_TIMEOUT        => 25,
    CURLOPT_CONNECTTIMEOUT => 6,
    CURLOPT_FOLLOWLOCATION => false,
    CURLOPT_USERAGENT      => 'agenticplace-gate/1.0',
    CURLOPT_HTTPHEADER     => ['Accept: application/json', 'Authorization: Bearer ' . $token],
]);
$body = curl_exec($ch);
$code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
curl_close($ch);

if ($body === false || $code === 0 || $code >= 500) refuse(502, 'recognition could not be read');
if ($code === 401) refuse(401, 'sign in');
if ($code !== 200) refuse(403, 'denied');
$who = json_decode($body, true);
if (!is_overlord($who) && !(in_array($f, OVERSEER_FILES, true) && is_overseer($who))) refuse(403, 'denied');

// Sent from the disk as it is read, past the first line, so a large file (the television's video) never sits in memory.
$path = FROM . $f . '.php';
$h = @fopen($path, 'rb');
$first = $h === false ? false : fgets($h, 256);
if ($first === false || substr($first, -3) !== "?>\n") refuse(404, 'no such file');
$size = filesize($path);
if ($size === false) refuse(404, 'no such file');
while (ob_get_level() > 0) ob_end_clean();
@set_time_limit(600);
header('Content-Type: ' . FILES[$f]);
header('Content-Length: ' . ($size - strlen($first)));
fpassthru($h);
fclose($h);
