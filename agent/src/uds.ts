// uds.ts: JSON over HTTP on a Unix socket: how the keyless agent asks the keyed daemons for signatures.
import { request } from "node:http";

export function uds<T = any>(socketPath: string, method: "GET" | "POST", path: string, body?: unknown): Promise<{ status: number; json: T }> {
    return new Promise((resolve, reject) => {
        const data = body === undefined ? undefined : Buffer.from(JSON.stringify(body));
        const req = request(
            { socketPath, method, path, headers: data ? { "content-type": "application/json", "content-length": data.length } : {} },
            (res) => {
                let s = "";
                res.on("data", (c) => (s += c));
                res.on("end", () => {
                    try {
                        resolve({ status: res.statusCode ?? 0, json: s ? JSON.parse(s) : ({} as T) });
                    } catch (e) {
                        reject(e);
                    }
                });
            },
        );
        req.on("error", reject);
        req.setTimeout(60_000, () => req.destroy(new Error(`timeout on ${socketPath}${path}`)));
        if (data) req.write(data);
        req.end();
    });
}
