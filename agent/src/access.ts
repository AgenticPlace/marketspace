// access.ts: doors that open for the holders of a token or an NFT. New work, 2026-12-14. The doors are the rows of
// agent/access.json; what opens one is a rule of recognition.json, checked on the chain when the page asks. The public
// list says what each door needs. What is inside a door leaves this server only for a session whose wallet meets the
// rule at that moment, so the page has nothing to hide and nothing to leak.
//   GET /login333/access          the doors: title, what they need, where to get it
//   GET /login333/access/mine     (Bearer) the same doors, each open, closed or unread, and the inside of the open ones
import { isOverlord, type Recognition } from "./destinations.js";
import type { Hit, RecognitionConfig } from "./recognition.js";

export type Door = {
    id: string; title: string; holds: string[]; need: string; kind: string; state: string; get: string;
    inside: { say: string; links: { label: string; href: string }[]; note?: string };
};
type Session = (t: string | undefined | null) => { evm?: `0x${string}` } | null;

export function access(login: { app: { get: (path: string, h: (c: any) => any) => unknown }; session: Session }, recognize: (evm: `0x${string}`) => Promise<Recognition>,
    doors: Door[], known: Pick<RecognitionConfig, "rules" | "chains">) {
    const rules = new Map(known.rules.map((r) => [r.id, r]));
    for (const d of doors) {
        for (const id of d.holds) if (!rules.has(id)) throw new Error(`door ${d.id}: no rule "${id}" in recognition.json`);
        for (const u of [d.get, ...d.inside.links.map((l) => l.href)]) if (new URL(u).protocol !== "https:") throw new Error(`door ${d.id}: ${u} is not https`);
    }
    const front = ({ inside, holds, ...d }: Door) => d;
    const held = (h: Hit) => ({ label: rules.get(h.id)!.label, chain: known.chains[String(h.chain)]?.name ?? String(h.chain), contract: rules.get(h.id)!.contract ?? null,
        kind: rules.get(h.id)!.kind, ...(h.amount ? { amount: h.amount } : {}), ...(h.ids ? { ids: h.ids } : {}) });

    login.app.get("/access", (c: any) => c.json({ doors: doors.map(front) }));
    login.app.get("/access/mine", async (c: any) => {
        const s = login.session(c.req.header("authorization"));
        if (!s) return c.json({ error: "Sign in first." }, 401);
        if (!s.evm) return c.json({ error: "This sign-in has no EVM address to recognise." }, 403);
        let r: Recognition;
        try { r = await recognize(s.evm); } catch { return c.json({ error: "Recognition could not be read. Try again." }, 503); }
        const overlord = isOverlord(r);
        return c.json({
            address: s.evm, overlord,
            doors: doors.map((d) => {
                const mine = r.recognized.filter((h) => d.holds.includes(h.id));
                if (mine.length || overlord) return { ...front(d), door: "open", held: mine.map(held), inside: d.inside };
                return { ...front(d), door: r.errors.some((e) => d.holds.includes(e.id)) ? "unread" : "closed" };
            }),
        });
    });
}
