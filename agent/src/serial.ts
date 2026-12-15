// serial.ts: run async jobs one at a time. New work, 2026-12-14 (x402 audit, AgenticPlace/x402 AUDIT.md).
// signerd's spending routes read the 24 h total, await the network (mirror node, RPC, quotes) and only then record the
// spend. Two requests at once both read the same total and both pass the daily cap. Running each spending request to
// completion before the next starts closes that gap without restructuring every handler.
export function serial() {
    let tail: Promise<unknown> = Promise.resolve();
    return <T>(job: () => Promise<T>): Promise<T> => {
        const run = tail.then(job, job);
        tail = run.catch(() => undefined);
        return run;
    };
}
