<?php
// agenticplace.pythai.net's x402 config (the same shape as x402.json). A PHP file because it sits in the web root:
// a direct request runs it and prints nothing. TESTNET. payTo is agent-8004's address.
declare(strict_types=1);
return [
    'version' => 1, 'site' => 'https://agenticplace.pythai.net', 'name' => 'AgenticPlace', 'mode' => 'testnet',
    'rails' => ['base' => ['network' => 'eip155:84532', 'asset' => 'USDC', 'payTo' => '0x80040C8C06B886654bCc48fFf648514b7A2dC9F0', 'facilitator' => 'https://x402.org/facilitator']],
    'routes' => ['GET /api/x402-demo.php' => ['price' => '0.001', 'description' => 'Demo: proves AgenticPlace can take an x402 payment (testnet)', 'output' => ['paid' => true, 'by' => '0x…']]],
];
