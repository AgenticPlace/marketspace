// readonly-signerd.mjs: a stand-in for hedera-signerd that holds NO key. GET /status returns agent-8004's real public
// account data, so agent/src/server.ts can start against the live mirror node and facilitators; every POST (pay, HCS
// submit, draw, swap, register) is refused, so nothing is signed, sent or booked. Used by test/run/agent-server-live.sh.
import { createServer } from "node:http";
import { unlinkSync, existsSync } from "node:fs";
const sock = process.argv[2];
if (existsSync(sock)) unlinkSync(sock);
createServer((req, res) => {
    res.setHeader("content-type", "application/json");
    if (req.method === "GET" && req.url === "/status")
        return res.end(JSON.stringify({ accountId: "0.0.11711769", evm: "0x80040C8C06B886654bCc48fFf648514b7A2dC9F0", network: "hedera:testnet", topicId: "0.0.11711903", spent24h: "0", maxPerPayment: "100000000", maxPerDay: "500000000" }));
    res.statusCode = 503;
    res.end(JSON.stringify({ error: `read-only stand-in: ${req.method} ${req.url} refused (no key here)` }));
}).listen(sock);
