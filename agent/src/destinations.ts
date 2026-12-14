// destinations.ts: where a recognised wallet goes next. New work, 2026-12-13. Recognition (recognition.ts) says who a
// wallet is; this says which page suits it, from the rows of agent/destinations.json, so sending the holders of a
// token to a substrate is a row and not code. The answer is a convenience for the browser and never an access
// decision: what lies behind the OVERLORD door is still checked by gate() in login-wire.ts and by gate.php.
import type { Hit, RecognitionConfig, Rung } from "./recognition.js";

/** The rank from which a wallet stays on the OVERLORD page, and the rank its server gates ask for. */
export const OVERLORD_RANK = 7;

type Place = { id: string; label: string; url: string };
export type Route = Place & { holds?: string; rung?: string };
export type DestinationConfig = { hosts: string[]; routes: Route[]; default: Place };
export type Destination = { id: string; stay: true } | (Place & { why: string; auto: boolean });
export type Recognition = { rung: Rung; recognized: Hit[]; errors: { id: string; error: string }[] };

/** Checks the rows once, at start: a bad row stops the server rather than sending someone somewhere unintended. */
export function createRouter(cfg: DestinationConfig, known: Pick<RecognitionConfig, "rungs" | "rules">) {
    const rank = new Map(known.rungs.map((r) => [r.id, r.rank]));
    const rules = new Set(known.rules.map((r) => r.id));
    for (const p of [...cfg.routes, cfg.default]) {
        const u = new URL(p.url);
        if (u.protocol !== "https:" || u.port || u.username || u.password || !cfg.hosts.includes(u.hostname)) throw new Error(`destination ${p.id}: ${p.url} is not https on a listed host`);
    }
    for (const r of cfg.routes) {
        if (!r.holds === !r.rung) throw new Error(`destination ${r.id}: give 'holds' or 'rung', one of the two`);
        if (r.holds && !rules.has(r.holds)) throw new Error(`destination ${r.id}: no rule "${r.holds}" in recognition.json`);
        if (r.rung && !rank.has(r.rung)) throw new Error(`destination ${r.id}: no rung "${r.rung}" in recognition.json`);
    }
    // the rows that make an OVERLORD: while one of them cannot be read, this wallet may be the OVERLORD
    const high = new Set(known.rules.filter((r) => (rank.get(r.rung) ?? 0) >= OVERLORD_RANK).map((r) => r.id));

    return (r: Recognition): Destination => {
        if (r.rung.rank >= OVERLORD_RANK) return { id: "overlord", stay: true };
        const held = new Map(r.recognized.map((h) => [h.id, h.label]));
        const hit = cfg.routes.find((x) => (x.holds ? held.has(x.holds) : x.rung === r.rung.id));
        const to = hit ?? cfg.default;
        return { id: to.id, label: to.label, url: to.url, why: (hit?.holds && held.get(hit.holds)) || r.rung.label, auto: !r.errors.some((e) => high.has(e.id)) };
    };
}
