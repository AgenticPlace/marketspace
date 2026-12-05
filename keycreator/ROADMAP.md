# keycreator: roadmap

Written 2026-12-05 (UTC). This folder's open items are kept with the vault's, in
[vault/ROADMAP.md](../vault/ROADMAP.md), because the two were reviewed together.

One known limit, stated in `seal.sh`: while a key is imported it is in the `cast` process's argument list for a moment,
which other local users can read unless `/proc` is mounted with `hidepid`. Closing it needs a `cast` that reads the key
another way, or an import written in-house.
