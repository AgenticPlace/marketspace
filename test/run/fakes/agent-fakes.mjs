// Local fakes for test/run/agent-server-smoke.sh: a signerd socket, an x402 facilitator and a mirror node (balance 10 HBAR).
import http from "node:http"; import fs from "node:fs";
const sock = process.argv[2]; try { fs.unlinkSync(sock); } catch {}
http.createServer((q, r) => { let b=""; q.on("data",c=>b+=c); q.on("end",()=>{ r.setHeader("content-type","application/json");
  if (q.url==="/status") return r.end(JSON.stringify({accountId:"0.0.5005",evm:"0x80040C8C06B886654bCc48fFf648514b7A2dC9F0",network:"hedera:testnet",topicId:"0.0.7777"}));
  if (q.url==="/hcs/submit") return r.end(JSON.stringify({transactionId:"0.0.5005@1.1",sequence:"1"}));
  r.statusCode=404; r.end("{}"); }); }).listen(sock);
http.createServer((q, r) => { r.setHeader("content-type","application/json");
  if (q.url.endsWith("/supported")) return r.end(JSON.stringify({kinds:[{x402Version:2,scheme:"exact",network:"hedera:testnet",extra:{feePayer:"0.0.7162784"}},{x402Version:2,scheme:"exact",network:"eip155:84532"}],extensions:[],signers:{}}));
  if (q.url.startsWith("/api/v1/accounts/")) return r.end(JSON.stringify({account:"0.0.5005",max_automatic_token_associations:-1,balance:{balance:1000000000}}));
  if (q.url.includes("exchangerate")) return r.end(JSON.stringify({current_rate:{cent_equivalent:146460,hbar_equivalent:30000,expiration_time:1}}));
  if (q.url.includes("supply")) return r.end(JSON.stringify({released_supply:"1",total_supply:"2"}));
  r.statusCode=404; r.end("{}"); }).listen(8499, "127.0.0.1");
