<?php
/**
 * gate.php: hands an OVERLORD page's files to a recognised session, and to nobody else.
 *
 * The files live in private/ as *.php whose first line stops any direct request (404, nothing sent). This script is the
 * only way to them. It takes the session token the visitor got from the OVERLORD protocol sign-in (login333), asks the
 * agent server what that session is recognised as, and sends the file only at the OVERLORD rung or above. The decision
 * is made here on the server from the agent server's answer; nothing the browser says about itself is believed.
 *
 *   POST /overlord/gate.php?f=<name>      body: token=<session token>
 *   200 the file · 401 no valid session · 403 not recognised · 404 unknown name · 502 the agent server did not answer
 *
 * Source: deploy/docroot/overlord/ in the AgenticPlace repository. Nothing is written, logged or stored.
 */
const RECOGNIZE = 'https://agents.agenticplace.pythai.net/login333/recognize';
const RANK = 7; // OVERLORD on the ladder in agent/recognition.json
const FILES = [
    'deploy.html'        => 'text/html; charset=utf-8',
    'deploy.js'          => 'text/javascript; charset=utf-8',
    'name-registry.json' => 'application/json; charset=utf-8',
    'bridge.html'        => 'text/html; charset=utf-8',
    'bridge.js'          => 'text/javascript; charset=utf-8',
    'bridge.json'        => 'application/json; charset=utf-8',
    'inft.html'          => 'text/html; charset=utf-8',
    'inft.js'            => 'text/javascript; charset=utf-8',
    'inft.json'          => 'application/json; charset=utf-8',
    'inft-meta.js'       => 'text/javascript; charset=utf-8',
    'review.json'        => 'application/json; charset=utf-8',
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
    'handoff.md'         => 'text/plain; charset=utf-8',
    'handoff.json'       => 'application/json; charset=utf-8',
];

header('Cache-Control: no-store');
header('X-Robots-Tag: noindex, nofollow');
header('X-Content-Type-Options: nosniff');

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
$j = json_decode($body, true);
$rank = is_array($j) && isset($j['rung']['rank']) && is_numeric($j['rung']['rank']) ? (int)$j['rung']['rank'] : 0;
if ($rank < RANK) refuse(403, 'denied');

$raw = @file_get_contents(__DIR__ . '/private/' . $f . '.php');
$cut = $raw === false ? false : strpos($raw, "?>\n");
if ($cut === false) refuse(404, 'no such file');
header('Content-Type: ' . FILES[$f]);
echo substr($raw, $cut + 3);
