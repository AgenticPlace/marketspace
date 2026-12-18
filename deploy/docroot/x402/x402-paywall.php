<?php
/**
 * x402 v2 paywall for PHP 8.1+, in one file. For shared hosting (Hostinger) as well as a VPS.
 *
 *   require __DIR__ . '/../../x402/x402.php';
 *   $pay = new X402(__DIR__ . '/../../x402/x402.json', __DIR__ . '/../../x402/state');   // both OUTSIDE public_html
 *   $pay->protect('GET /api/report.php', function (X402Payment $p) {
 *       header('Content-Type: application/json');
 *       echo json_encode(['report' => '...']);
 *   });
 *
 * Same config, same rules and the same on-disk replay guard as the TypeScript and Python versions: see src/seller.ts for
 * the reasoning. The handler's output is held back until the payment has settled. Needs the curl extension.
 * Serve ONE priced resource per script: protection is by script, not by URL pattern.
 */
declare(strict_types=1);

final class X402ConfigError extends InvalidArgumentException {}

final class X402Answer
{
    /** @param array<string,string> $headers @param array<string,mixed> $body */
    public function __construct(public int $status, public array $headers, public array $body = []) {}
}

final class X402Payment
{
    public bool $open = true;
    /** @param array<string,mixed> $offer @param list<array<string,mixed>> $offers */
    public function __construct(public readonly string $route, public readonly string $url, public readonly array $offer, public readonly string $payer,
        public readonly array $offers, public readonly string $claim, public readonly string $facilitator, public readonly string $request) {}
}

final class X402
{
    private const MAX_HEADER = 65536, FRESH_MS = 900000, STALE_MS = 86400000, EXPOSE = 'PAYMENT-REQUIRED, PAYMENT-RESPONSE';
    private static ?array $networks = null;
    /** @var array{config:array,origin:string,rails:array,routes:array} */
    public readonly array $site;
    private array $mem = [];
    /** @var callable(string,string,?string,int):array{0:int,1:mixed} */
    private $http;
    /** @var callable():int milliseconds */
    private $now;

    public function __construct(string|array $config, private readonly string $stateDir, ?callable $http = null, ?callable $now = null)
    {
        $root = realpath((string)($_SERVER['DOCUMENT_ROOT'] ?? '')) ?: null;
        if ($root !== null && $root !== '/' && PHP_SAPI !== 'cli') {
            foreach ([$stateDir, is_string($config) ? dirname($config) : null] as $d) {
                if ($d === null) continue;
                $real = realpath($d) ?: realpath(dirname($d)) ?: $d;
                if (str_starts_with($real . '/', $root . '/')) throw new X402ConfigError("x402: $d is inside the web root, where anyone could download it");
            }
        }
        if (is_string($config)) {
            $raw = file_get_contents($config);
            if ($raw === false) throw new X402ConfigError('x402: cannot read the config');
            $config = json_decode($raw, true, 64, JSON_THROW_ON_ERROR);
        }
        $this->site = self::parseSite($config);
        if (!is_dir("$stateDir/claims") && !@mkdir("$stateDir/claims", 0700, true) && !is_dir("$stateDir/claims")) throw new RuntimeException('x402: cannot create the state directory');
        $this->http = $http ?? self::curl(...);
        $this->now = $now ?? static fn (): int => (int)floor(microtime(true) * 1000);
    }

    // ── units and registry ──────────────────────────────────────────────────────────────────────────────────────
    private static function networks(): array
    {
        return self::$networks ??= json_decode((string)file_get_contents(__DIR__ . '/registry.json'), true, 64, JSON_THROW_ON_ERROR)['networks'];
    }
    public static function atomic(mixed $v, string $what = 'amount'): string
    {
        if (!is_string($v) || !preg_match('/\A[0-9]{1,78}\z/', $v) || ltrim($v, '0') === '') throw new InvalidArgumentException("$what: must be a positive string of digits (atomic units)");
        return ltrim($v, '0');
    }
    private static function int0(string $d): string { $t = ltrim($d, '0'); return $t === '' ? '0' : $t; }
    public static function normalizeAccount(mixed $a): string
    {
        $s = is_scalar($a) ? trim((string)$a) : '';
        if (preg_match('/\A0x[0-9a-fA-F]{40}\z/', $s)) return strtolower($s);
        if (preg_match('/\A([0-9]+)\.([0-9]+)\.([0-9]+)(?:-[a-z]{5})?\z/', $s, $m)) return self::int0($m[1]) . '.' . self::int0($m[2]) . '.' . self::int0($m[3]);
        return $s;
    }
    public static function canonicalNetwork(string $n): string
    {
        if (isset(self::networks()[$n])) return $n;
        foreach (self::networks() as $k => $v) if (in_array($n, $v['aliases'] ?? [], true)) return $k;
        return $n;
    }
    public static function networkInfo(mixed $n): ?array { return is_string($n) ? (self::networks()[self::canonicalNetwork($n)] ?? null) : null; }
    public static function findAsset(string $network, mixed $idOrSymbol): ?array
    {
        if (!is_string($idOrSymbol)) return null;
        foreach (self::networkInfo($network)['assets'] ?? [] as $a) if (self::normalizeAccount($a['id']) === self::normalizeAccount($idOrSymbol) || $a['symbol'] === $idOrSymbol) return $a;
        return null;
    }
    public static function priceToAtomic(mixed $price, int $decimals): string
    {
        if (!is_string($price) || !preg_match('/\A([0-9]{1,30})(?:\.([0-9]{1,30}))?\z/', $price, $m)) throw new InvalidArgumentException('price must be a decimal string like "0.002"');
        $frac = rtrim($m[2] ?? '', '0');
        if (strlen($frac) > $decimals) throw new InvalidArgumentException("price $price has more than $decimals decimals");
        $v = ltrim($m[1] . str_pad($frac, $decimals, '0'), '0');
        if ($v === '') throw new InvalidArgumentException('price must be more than zero');
        return $v;
    }

    // ── x402.json ───────────────────────────────────────────────────────────────────────────────────────────────
    private static function need(bool $ok, string $msg): void { if (!$ok) throw new X402ConfigError($msg); }
    private static function isMap(mixed $x): bool { return is_array($x) && ($x === [] || !array_is_list($x)); }
    private static function only(mixed $o, array $keys, string $at): void
    {
        self::need(self::isMap($o), "$at: not an object");
        foreach (array_keys($o) as $k) self::need(in_array((string)$k, $keys, true), "$at: unknown key \"$k\"");
    }
    public static function validPayTo(string $network, mixed $p): bool
    {
        if (!is_string($p)) return false;
        return match (explode(':', $network)[0]) {
            'eip155' => preg_match('/\A0x[0-9a-fA-F]{40}\z/', $p) === 1 && !preg_match('/\A0x0{40}\z/', $p),
            'hedera' => preg_match('/\A0\.0\.[1-9][0-9]*\z/', $p) === 1,
            'algorand' => preg_match('/\A[A-Z2-7]{58}\z/', $p) === 1,
            default => false,
        };
    }
    private static function validUrl(mixed $u): bool
    {
        if (!is_string($u) || !preg_match('#\Ahttps?://[^\s?\#]+\z#', $u)) return false;
        return str_starts_with($u, 'https://') || preg_match('#\Ahttp://(localhost|127\.0\.0\.1)(:[0-9]+)?(/|\z)#', $u) === 1;
    }
    public static function parseSite(mixed $c): array
    {
        self::only($c, ['$schema', '_comment', 'version', 'site', 'name', 'mode', 'rails', 'routes', 'ownAccounts', 'cors'], 'config');
        self::need(($c['version'] ?? null) === 1, 'config: version must be 1');
        self::need(self::validUrl($c['site'] ?? null) && preg_match('#\Ahttps?://[^/]+\z#', $c['site']) === 1, 'config: site must be an https origin with no path');
        self::need(is_string($c['name'] ?? null) && preg_match('/\A[\x20-\x7e]{1,32}\z/', $c['name']) === 1, 'config: name must be 1 to 32 printable ASCII characters');
        self::need(in_array($c['mode'] ?? null, ['testnet', 'mainnet'], true), 'config: mode must be "testnet" or "mainnet"');
        self::need(is_bool($c['cors'] ?? true), 'config: cors must be true or false');
        $own = $c['ownAccounts'] ?? [];
        self::need(is_array($own) && array_is_list($own) && array_filter($own, 'is_string') === $own, 'config: ownAccounts must be a list of strings');
        self::need(self::isMap($c['rails'] ?? null) && $c['rails'] !== [], 'config: no rails');
        self::need(self::isMap($c['routes'] ?? null) && $c['routes'] !== [], 'config: no routes');

        $rails = [];
        foreach ($c['rails'] as $name => $r) {
            $at = "rail $name";
            self::only($r, ['_comment', 'network', 'asset', 'payTo', 'facilitator'], $at);
            $info = self::networkInfo($r['network'] ?? null);
            self::need($info !== null, "$at: network is not in the registry");
            $net = $r['network'];
            self::need(self::canonicalNetwork($net) === $net, "$at: write the network as " . self::canonicalNetwork($net));
            self::need($info['testnet'] === ($c['mode'] === 'testnet'), "$at: {$info['name']} is a " . ($info['testnet'] ? 'testnet' : 'mainnet') . ", but mode is {$c['mode']}");
            $asset = self::findAsset($net, $r['asset'] ?? null);
            self::need($asset !== null, "$at: asset is not in the registry for {$info['name']}");
            self::need(self::validPayTo($net, $r['payTo'] ?? null), "$at: payTo is not an account on {$info['name']}");
            self::need(self::validUrl($r['facilitator'] ?? null), "$at: facilitator must be an https URL");
            $rails[(string)$name] = ['name' => (string)$name, 'network' => $net, 'asset' => $asset, 'payTo' => $r['payTo'], 'facilitator' => rtrim($r['facilitator'], '/')];
        }
        $routes = [];
        foreach ($c['routes'] as $key => $r) {
            $at = "route $key";
            self::need(preg_match('#\A(GET|POST|PUT|PATCH|DELETE) (/[^\s?\#]*)\z#', (string)$key, $m) === 1, "$at: write it as \"METHOD /path\"");
            self::only($r, ['_comment', 'price', 'amounts', 'description', 'mimeType', 'rails', 'settle', 'maxTimeoutSeconds', 'input', 'output'], $at);
            self::need(is_string($r['description'] ?? null) && $r['description'] !== '', "$at: description is required: it is what a buyer sees before paying");
            $settle = $r['settle'] ?? 'after';
            self::need(in_array($settle, ['after', 'before'], true), "$at: settle must be \"after\" or \"before\"");
            $timeout = $r['maxTimeoutSeconds'] ?? 60;
            self::need(is_int($timeout) && $timeout >= 10 && $timeout <= 600, "$at: maxTimeoutSeconds must be 10 to 600");
            $amounts = $r['amounts'] ?? [];
            self::need(self::isMap($amounts), "$at: amounts must be an object");
            $use = $r['rails'] ?? array_map('strval', array_keys($rails));
            self::need(is_array($use) && array_is_list($use) && $use !== [], "$at: rails must be a non-empty list");
            foreach (array_keys($amounts) as $n) self::need(in_array((string)$n, $use, true), "$at: amounts names rail $n, which this route does not use");
            $offers = [];
            foreach ($use as $n) {
                self::need(is_string($n) && isset($rails[$n]), "$at: rails names a rail that does not exist");
                $rail = $rails[$n];
                try {
                    if (array_key_exists($n, $amounts)) $amount = self::atomic($amounts[$n], "amounts.$n");
                    else {
                        self::need($rail['asset']['usd'], "$at: {$rail['asset']['symbol']} is not USD-pegged, so set amounts.$n in atomic units");
                        $amount = self::priceToAtomic($r['price'] ?? null, $rail['asset']['decimals']);
                    }
                } catch (X402ConfigError $e) { throw $e; } catch (InvalidArgumentException $e) { throw new X402ConfigError("$at: " . $e->getMessage()); }
                $offers[] = ['rail' => $rail, 'amount' => $amount];
            }
            $routes[$key] = ['key' => $key, 'method' => $m[1], 'path' => $m[2], 'offers' => $offers, 'settle' => $settle, 'timeout' => $timeout, 'config' => $r];
        }
        return ['config' => $c, 'origin' => $c['site'], 'rails' => $rails, 'routes' => $routes];
    }

    /** One offer as it goes into the 402, or the reason this rail cannot be offered now. */
    public static function offerFor(array $rail, string $amount, int $timeout, ?array $supported): array|string
    {
        if ($supported === null) return "{$rail['name']}: {$rail['facilitator']} did not answer /supported";
        $kind = null;
        foreach (is_array($supported['kinds'] ?? null) ? $supported['kinds'] : [] as $k) {
            if (is_array($k) && ($k['x402Version'] ?? null) === 2 && ($k['scheme'] ?? null) === 'exact' && is_string($k['network'] ?? null) && self::canonicalNetwork($k['network']) === $rail['network']) { $kind = $k; break; }
        }
        if ($kind === null) return "{$rail['name']}: {$rail['facilitator']} does not settle {$rail['network']}";
        if (isset($rail['asset']['eip712'])) $extra = $rail['asset']['eip712'];
        else {
            $fee = $kind['extra']['feePayer'] ?? null;
            if (!is_string($fee) || $fee === '') return "{$rail['name']}: {$rail['facilitator']} names no feePayer for {$rail['network']}";
            $extra = ['feePayer' => $fee];
        }
        return ['scheme' => 'exact', 'network' => $rail['network'], 'asset' => $rail['asset']['id'], 'amount' => $amount, 'payTo' => $rail['payTo'], 'maxTimeoutSeconds' => $timeout, 'extra' => $extra];
    }

    public function wellKnown(): array
    {
        $items = [];
        foreach ($this->site['routes'] as $r) {
            $i = ['method' => $r['method'], 'url' => $this->site['origin'] . $r['path'], 'description' => $r['config']['description']];
            if (!empty($r['config']['price'])) $i['priceUsd'] = $r['config']['price'];
            $i['rails'] = array_map(static fn ($o) => ['network' => $o['rail']['network'], 'asset' => $o['rail']['asset']['id'], 'symbol' => $o['rail']['asset']['symbol'], 'amount' => $o['amount']], $r['offers']);
            foreach (['input', 'output'] as $k) if (array_key_exists($k, $r['config'])) $i[$k] = $r['config'][$k];
            $items[] = $i;
        }
        return ['version' => 1, 'resources' => array_column($items, 'url'), 'name' => $this->site['config']['name'], 'mode' => $this->site['config']['mode'], 'items' => $items];
    }

    // ── state on disk: the layout of src/store.ts ───────────────────────────────────────────────────────────────
    private function claim(string $key): bool
    {
        $f = $this->stateDir . '/claims/' . hash('sha256', $key);
        $h = @fopen($f, 'x');
        if ($h === false) {
            if (file_exists($f)) return false;
            throw new RuntimeException('x402: cannot write the replay guard');   // stop selling rather than sell twice
        }
        fwrite($h, $key . "\n");
        fclose($h);
        @chmod($f, 0600);
        return true;
    }
    private function release(string $key): void { @unlink($this->stateDir . '/claims/' . hash('sha256', $key)); }
    private function line(X402Payment $p, string $kind, string $tx, string $payer, string $reason = ''): void
    {
        $ms = ($this->now)();
        $l = ['ts' => gmdate('Y-m-d\TH:i:s', intdiv($ms, 1000)) . sprintf('.%03dZ', $ms % 1000), 'kind' => $kind, 'route' => $p->route, 'url' => $p->url, 'network' => $p->offer['network'], 'asset' => $p->offer['asset'],
            'amount' => $p->offer['amount'], 'payTo' => $p->offer['payTo'], 'payer' => $payer, 'tx' => $tx, 'facilitator' => $p->facilitator];
        if ($reason !== '') $l['reason'] = $reason;
        $f = $this->stateDir . '/ledger.jsonl';
        $new = !file_exists($f);
        if (file_put_contents($f, self::json($l) . "\n", FILE_APPEND | LOCK_EX) === false) error_log('x402: LEDGER WRITE FAILED ' . self::json($l));
        if ($new) @chmod($f, 0600);
    }

    // ── payments ────────────────────────────────────────────────────────────────────────────────────────────────
    private static function json(mixed $o): string { return json_encode($o, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE | JSON_THROW_ON_ERROR); }

    /** @return array{0:int,1:mixed} */
    private static function curl(string $method, string $url, ?string $body, int $timeout): array
    {
        $c = curl_init($url);
        curl_setopt_array($c, [CURLOPT_RETURNTRANSFER => true, CURLOPT_CUSTOMREQUEST => $method, CURLOPT_TIMEOUT => $timeout, CURLOPT_CONNECTTIMEOUT => 8, CURLOPT_FOLLOWLOCATION => false,
            CURLOPT_HTTPHEADER => ['Content-Type: application/json', 'Accept: application/json', 'User-Agent: x402-paywall/0.2']] + ($body === null ? [] : [CURLOPT_POSTFIELDS => $body]));
        $r = curl_exec($c);
        if ($r === false) throw new RuntimeException('unreachable: ' . curl_error($c));
        return [(int)curl_getinfo($c, CURLINFO_RESPONSE_CODE), json_decode((string)$r, true, 64, JSON_THROW_ON_ERROR)];
    }

    private function supported(string $fac): ?array
    {
        $now = ($this->now)();
        $f = $this->stateDir . '/supported-' . substr(hash('sha256', $fac), 0, 16) . '.json';
        $hit = $this->mem[$fac] ?? (is_file($f) ? json_decode((string)file_get_contents($f), true) : null);
        if (!is_array($hit) || !is_array($hit['body'] ?? null) || !is_int($hit['at'] ?? null)) $hit = null;
        if ($hit && $now - $hit['at'] < self::FRESH_MS) return $hit['body'];
        try {
            [$status, $body] = ($this->http)('GET', "$fac/supported", null, 8);
            if ($status !== 200 || !is_array($body) || !is_array($body['kinds'] ?? null)) throw new RuntimeException("HTTP $status");
            $this->mem[$fac] = ['at' => $now, 'body' => $body];
            $tmp = $f . '.' . bin2hex(random_bytes(6)) . '.tmp';
            if (@file_put_contents($tmp, self::json($this->mem[$fac])) !== false) @rename($tmp, $f);
            return $body;
        } catch (Throwable $e) {
            error_log("x402: $fac/supported: " . $e->getMessage());
            return $hit && $now - $hit['at'] < self::STALE_MS ? $hit['body'] : null;
        }
    }

    /** @return list<array<string,mixed>> */
    public function offers(array $route): array
    {
        $out = [];
        foreach ($route['offers'] as $o) {
            $x = self::offerFor($o['rail'], $o['amount'], $route['timeout'], $this->supported($o['rail']['facilitator']));
            if (is_string($x)) error_log("x402: rail left out: $x"); else $out[] = $x;
        }
        return $out;
    }

    public static function canonicalB64(mixed $s): bool { return is_string($s) && $s !== '' && ($d = base64_decode($s, true)) !== false && base64_encode($d) === $s; }

    public static function replayKey(string $network, string $asset, mixed $p): ?string
    {
        if (!is_array($p)) return null;
        $ns = explode(':', $network)[0];
        if ($ns === 'eip155') {
            $a = $p['authorization'] ?? null;
            if (!is_array($a) || !is_string($a['from'] ?? null) || !preg_match('/\A0x[0-9a-fA-F]{40}\z/', $a['from']) || !is_string($a['nonce'] ?? null) || !preg_match('/\A0x[0-9a-fA-F]{64}\z/', $a['nonce'])) return null;
            return "$network|" . self::normalizeAccount($asset) . '|' . strtolower($a['from']) . '|' . strtolower($a['nonce']);
        }
        if ($ns === 'algorand') {
            $g = $p['paymentGroup'] ?? null; $i = $p['paymentIndex'] ?? null;
            $tx = is_array($g) && array_is_list($g) && count($g) <= 16 && is_int($i) ? ($g[$i] ?? null) : null;
        } else $tx = $p['transaction'] ?? null;
        return self::canonicalB64($tx) ? "$network|" . hash('sha256', $tx) : null;
    }

    /** @param list<array<string,mixed>> $offers */
    public static function matchOffer(array $offers, mixed $a): ?array
    {
        if (!is_array($a)) return null;
        foreach ($offers as $o) {
            foreach (['scheme', 'network', 'amount'] as $k) if (($a[$k] ?? null) !== $o[$k]) continue 2;
            foreach (['asset', 'payTo'] as $k) if (!is_string($a[$k] ?? null) || self::normalizeAccount($a[$k]) !== self::normalizeAccount($o[$k])) continue 2;
            return $o;
        }
        return null;
    }

    private function cors(): array { return ($this->site['config']['cors'] ?? true) ? ['Access-Control-Allow-Origin' => '*', 'Access-Control-Expose-Headers' => self::EXPOSE] : []; }

    public function route(string $key): array
    {
        return $this->site['routes'][$key] ?? throw new X402ConfigError("x402: route \"$key\" is not in x402.json");   // never fall through to free
    }

    public function preflight(string $key, string $requested = ''): X402Answer
    {
        $r = $this->route($key);
        $asked = array_slice(array_filter(array_map(static fn ($h) => strtolower(trim($h)), explode(',', $requested)), static fn ($h) => preg_match('/\A[a-z0-9-]{1,64}\z/', $h) === 1), 0, 20);
        return new X402Answer(204, $this->cors() + ['Access-Control-Allow-Methods' => "{$r['method']}, OPTIONS", 'Access-Control-Allow-Headers' => implode(', ', array_unique(['content-type', 'payment-signature', ...$asked])), 'Access-Control-Max-Age' => '86400']);
    }

    private function refuse(int $status, string $error, array $offers = [], ?array $route = null, string $url = '', ?array $response = null): X402Answer
    {
        $headers = $this->cors() + ['Content-Type' => 'application/json', 'Cache-Control' => 'no-store'];
        $body = ['error' => $error];
        if ($offers && $route) {
            $body = ['x402Version' => 2, 'error' => $error,
                'resource' => ['url' => $url, 'description' => $route['config']['description'], 'mimeType' => $route['config']['mimeType'] ?? 'application/json', 'serviceName' => $this->site['config']['name']],
                'accepts' => $offers];
            $headers['PAYMENT-REQUIRED'] = base64_encode(self::json($body));
        }
        if ($response !== null) $headers['PAYMENT-RESPONSE'] = base64_encode(self::json($response));
        return new X402Answer($status, $headers, $body);
    }

    private function call(string $fac, string $path, string $request, int $timeout): array
    {
        [$status, $j] = ($this->http)('POST', $fac . $path, $request, $timeout);
        if (!is_array($j)) throw new RuntimeException("$path: HTTP $status, not an object");
        return $j;
    }

    public function open(string $key, ?string $signature, ?string $path = null): X402Answer|X402Payment
    {
        $route = $this->route($key);
        $url = $this->site['origin'] . ($path ?? $route['path']);
        $offers = $this->offers($route);
        if (!$offers) return $this->refuse(503, 'no payment rail is available right now; nothing was charged');
        $ask = fn (string $error, int $status = 402, ?array $response = null) => $this->refuse($status, $error, $offers, $route, $url, $response);
        if ($signature === null || $signature === '') return $ask('PAYMENT-SIGNATURE header is required');
        if (strlen($signature) > self::MAX_HEADER) return $ask('PAYMENT-SIGNATURE is too large', 400);
        $raw = base64_decode($signature, true);
        // Decoded twice: as arrays to check it, as objects to forward it, because PHP arrays turn {} into [].
        $p = $raw === false ? null : json_decode($raw, true, 64);
        $forward = $raw === false ? null : json_decode($raw, false, 64, JSON_BIGINT_AS_STRING);
        if (!is_array($p) || !is_object($forward)) return $ask('PAYMENT-SIGNATURE is not base64 JSON', 400);
        if (($p['x402Version'] ?? null) !== 2 || !is_array($p['payload'] ?? null)) return $ask('PAYMENT-SIGNATURE is not an x402 v2 payment', 400);
        $offer = self::matchOffer($offers, $p['accepted'] ?? null);
        if ($offer === null) return $ask('the payment does not match a current offer');
        $claim = self::replayKey($offer['network'], $offer['asset'], $p['payload']);
        if ($claim === null) return $ask('the payment payload is malformed', 400);
        $auth = $p['payload']['authorization'] ?? [];
        if (str_starts_with($offer['network'], 'eip155:') && (($auth['value'] ?? null) !== $offer['amount'] || self::normalizeAccount($auth['to'] ?? null) !== self::normalizeAccount($offer['payTo']))) return $ask('the signed authorization does not match the offer');
        if (!$this->claim($claim)) return $ask('this payment was already used');

        $fac = '';
        foreach ($route['offers'] as $o) if ($o['rail']['network'] === $offer['network'] && $o['rail']['asset']['id'] === $offer['asset'] && $o['rail']['payTo'] === $offer['payTo']) { $fac = $o['rail']['facilitator']; break; }
        $forward->accepted = $offer;
        $request = self::json(['x402Version' => 2, 'paymentPayload' => $forward, 'paymentRequirements' => $offer]);
        try {
            $v = $this->call($fac, '/verify', $request, 15);
            if (!is_bool($v['isValid'] ?? null)) throw new RuntimeException('/verify: no isValid in the answer');
        } catch (Throwable $e) {
            $this->release($claim);
            error_log("x402: $fac: " . $e->getMessage());
            return $this->refuse(503, 'the payment could not be checked; nothing was charged');
        }
        if (!$v['isValid']) {
            $this->release($claim);
            $reason = is_string($v['invalidReason'] ?? null) ? $v['invalidReason'] : 'invalid_payload';
            return $ask("payment refused: $reason", 402, ['success' => false, 'errorReason' => $reason, 'transaction' => '', 'network' => $offer['network']]);
        }
        $payer = is_string($v['payer'] ?? null) ? $v['payer'] : (string)($auth['from'] ?? '');
        return new X402Payment($key, $url, $offer, $payer, $offers, $claim, $fac, $request);
    }

    public function cancel(X402Payment $p): void { if ($p->open) { $p->open = false; $this->release($p->claim); } }

    /** Charge. Headers to add to the product's response, or an X402Answer to send instead of it. @return X402Answer|array<string,string> */
    public function settle(X402Payment $p): X402Answer|array
    {
        if (!$p->open) throw new LogicException('x402: payment already settled or cancelled');
        $p->open = false;
        $net = $p->offer['network'];
        $route = $this->route($p->route);
        // The money may have moved and we cannot tell: keep the claim, write it down, and do not deliver.
        $unresolved = function (string $tx, string $reason) use ($p, $net): X402Answer {
            $this->line($p, 'unresolved', $tx, $p->payer, $reason);
            error_log("x402: UNRESOLVED payment on {$p->route}: $reason $tx");
            return $this->refuse(502, 'settlement could not be confirmed; do not pay again, contact the seller with this response', [], null, '',
                ['success' => false, 'errorReason' => 'settlement_pending', 'transaction' => $tx, 'network' => $net, 'payer' => $p->payer]);
        };
        try { $s = $this->call($p->facilitator, '/settle', $p->request, 60); } catch (Throwable $e) { return $unresolved('', $e->getMessage()); }
        $tx = is_string($s['transaction'] ?? null) ? $s['transaction'] : '';
        $payer = is_string($s['payer'] ?? null) && $s['payer'] !== '' ? $s['payer'] : $p->payer;
        if (($s['success'] ?? null) !== true) {
            $reason = is_string($s['errorReason'] ?? null) ? $s['errorReason'] : 'unexpected_settle_error';
            if (($s['success'] ?? null) !== false || $reason === 'settlement_pending') return $unresolved($tx, $reason);
            $this->release($p->claim);
            return $this->refuse(402, "payment failed: $reason", $p->offers, $route, $p->url, ['success' => false, 'errorReason' => $reason, 'transaction' => $tx, 'network' => $net, 'payer' => $payer]);
        }
        if ($tx === '') return $unresolved('', 'success without a transaction');
        if (isset($s['network']) && self::canonicalNetwork((string)$s['network']) !== $net) return $unresolved($tx, 'settled on another network');
        if (!$this->claim("tx|$net|$tx")) return $this->refuse(402, 'this transaction already paid for another call', $p->offers, $route, $p->url);
        $own = array_map(self::normalizeAccount(...), [...($this->site['config']['ownAccounts'] ?? []), ...array_values(array_column($this->site['rails'], 'payTo'))]);
        $this->line($p, $this->site['config']['mode'] === 'testnet' || in_array(self::normalizeAccount($payer), $own, true) ? 'test' : 'earn', $tx, $payer);
        return $this->cors() + ['Cache-Control' => 'no-store', 'PAYMENT-RESPONSE' => base64_encode(self::json(['success' => true, 'transaction' => $tx, 'network' => $net, 'payer' => $payer]))];
    }

    // ── the part a page calls ───────────────────────────────────────────────────────────────────────────────────
    private static function send(X402Answer $a): void
    {
        http_response_code($a->status);
        foreach ($a->headers as $k => $v) header("$k: $v");
        if ($a->status !== 204) echo self::json($a->body);
    }

    /** Answer this request: ask for payment, or run $handler, charge, and send what it printed. */
    public function protect(string $key, callable $handler): void
    {
        $route = $this->route($key);
        $method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
        if ($method === 'OPTIONS') { self::send($this->preflight($key, (string)($_SERVER['HTTP_ACCESS_CONTROL_REQUEST_HEADERS'] ?? ''))); return; }
        if ($method !== $route['method']) { self::send(new X402Answer(405, ['Allow' => "{$route['method']}, OPTIONS", 'Content-Type' => 'application/json'], ['error' => 'method not allowed'])); return; }
        ignore_user_abort(true);                 // a buyer who hangs up must not stop a charge from being booked
        set_time_limit(180);
        $path = parse_url((string)($_SERVER['REQUEST_URI'] ?? ''), PHP_URL_PATH);
        $o = $this->open($key, $_SERVER['HTTP_PAYMENT_SIGNATURE'] ?? null, is_string($path) ? $path : null);
        if ($o instanceof X402Answer) { self::send($o); return; }
        $paid = null;
        if ($route['settle'] === 'before') {
            $paid = $this->settle($o);
            if ($paid instanceof X402Answer) { self::send($paid); return; }
            foreach ($paid as $k => $v) header("$k: $v");      // now, so the receipt goes out even if the handler flushes
        }
        // exit() or a fatal error inside the handler would flush its output unpaid: discard it and release the payment.
        $finished = false;
        $level = ob_get_level();
        register_shutdown_function(function () use (&$finished, &$paid, $o, $level): void {
            if ($finished) return;
            while (ob_get_level() > $level) ob_end_clean();
            $this->cancel($o);
            if (!headers_sent()) { header_remove(); self::send(new X402Answer(500, ['Content-Type' => 'application/json'] + ($paid ?? []), ['error' => $paid ? 'the call failed after payment; quote PAYMENT-RESPONSE to the seller' : 'the call failed; nothing was charged'])); }
        });
        // The callback holds back what the handler prints, even if it calls ob_flush().
        $held = '';
        ob_start(static function (string $chunk, int $phase) use (&$held): string { if (!($phase & PHP_OUTPUT_HANDLER_CLEAN)) $held .= $chunk; return ''; });
        try { $handler($o); } catch (Throwable $e) {
            error_log("x402: handler for $key failed" . ($paid ? ' AFTER payment' : '') . ': ' . $e->getMessage());
            return;                              // the shutdown function answers
        }
        while (ob_get_level() > $level + 1) ob_end_flush();
        if (ob_get_level() > $level) ob_end_flush();           // into $held
        if ($paid === null && headers_sent()) {
            // flush() sent the status line before the charge. A refusal or a receipt could no longer be sent, so do not charge.
            $finished = true;
            $this->cancel($o);
            error_log("x402: the handler for $key called flush(); nothing was charged or delivered. Remove the flush() or use \"settle\": \"before\"");
            echo '{"error":"the call failed; nothing was charged"}';
            return;
        }
        $out = $held;
        $finished = true;
        $status = http_response_code();
        if ($paid === null) {
            if (is_int($status) && $status >= 400) { $this->cancel($o); echo $out; return; }
            $paid = $this->settle($o);
            if ($paid instanceof X402Answer) { header_remove(); self::send($paid); return; }
            foreach ($paid as $k => $v) header("$k: $v");
        }
        echo $out;
    }
}
