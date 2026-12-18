// destinations.ts: where a recognised wallet goes next. New work, 2026-12-13. Recognition (recognition.ts) says who a
// wallet is; this says which page suits it, from the rows of agent/destinations.json, so sending the holders of a
// token to a substrate is a row and not code. The answer is a convenience for the browser and never an access
// decision: what lies behind the OVERLORD door is still checked by gate() in login-wire.ts and by gate.php.
import type { Hit, RecognitionConfig, Rung } from "./recognition.js";

/** The two rules that are bankon.eth itself, as gate.php names them. A rank is not enough: MASTERMIND ranks above OVERLORD
 *  and comes with an NFT anyone can buy, so it has its own door (access.ts) and not the OVERLORD's. */
export const OVERLORD_RULES = ["bankon-owner", "bankon-primary"];
export const isOverlord = (r: { recognized?: { id: string; rung: string; chain: number }[] }) =>
    (r.recognized ?? []).some((h) => OVERLORD_RULES.includes(h.id) && h.rung === "overlord" && h.chain === 1);

type Place = { id: string; label: string; url: string };
export type Route = Place & { holds?: string | string[]; rung?: string }; // holds: any one of these rules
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
    const want = (r: Route) => (r.holds ? [r.holds].flat() : []);
    for (const r of cfg.routes) {
        if (!r.holds === !r.rung) throw new Error(`destination ${r.id}: give 'holds' or 'rung', one of the two`);
        for (const id of want(r)) if (!rules.has(id)) throw new Error(`destination ${r.id}: no rule "${id}" in recognition.json`);
        if (r.rung && !rank.has(r.rung)) throw new Error(`destination ${r.id}: no rung "${r.rung}" in recognition.json`);
    }

    return (r: Recognition): Destination => {
        if (isOverlord(r)) return { id: "overlord", stay: true };
        const held = new Map(r.recognized.map((h) => [h.id, h.label]));
        const hit = cfg.routes.find((x) => (x.holds ? want(x).some((id) => held.has(id)) : x.rung === r.rung.id));
        const to = hit ?? cfg.default;
        return { id: to.id, label: to.label, url: to.url, why: (hit && want(hit).map((id) => held.get(id)).find(Boolean)) || r.rung.label,
            auto: !r.errors.some((e) => OVERLORD_RULES.includes(e.id)) }; // while one of those cannot be read, this may be the OVERLORD
    };
}
