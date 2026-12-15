<?php
// GET /api/x402-demo.php: the testnet demo. State lives beside the web root, where no request can reach it.
declare(strict_types=1);
ini_set('display_errors', '0');
require __DIR__ . '/x402/x402-paywall.php';
(new X402(require __DIR__ . '/x402/x402-config.php', dirname(__DIR__, 2) . '/x402-state'))
    ->protect('GET /api/x402-demo.php', function (X402Payment $p): void {
        header('Content-Type: application/json');
        echo json_encode(['paid' => true, 'by' => $p->payer, 'network' => $p->offer['network']]);
    });
