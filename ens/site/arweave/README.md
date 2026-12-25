# The Names minter on Arweave (2026-12-24)

`python3 build.py <the minter as served> <out>` turns the served minter into a folder in which every file is under
Turbo's free size, so the minter publishes itself: drop the folder's files into the Names page, untick the default
files, and press Publish. The library is cut into `sdk-0.txt` … and joined again in the browser.

| Published | Id | For |
|---|---|---|
| The minter, with the owner's editing | `HvDFzHnu4GzUj_XB0P3IJp8qpnRZoK_nVYnvPB-4EVs` (with the live-page editor, share cards and favicon choice; before it: `MQX940nKeEwIWl7hJokblUb_P7kY0wBYQtcbyLlpTGE`, `sck7ajbNCLM-7tGL8DaMN0F_bUVIXGz5wycUMa91_ic`) | `overlord_overlord.ar.io` (the owner changes where the name points) |
| The overlord page, its OVERLORD gate leading to the minter | `8KqEMlDwzcLtXbbyqu-Q7uY1NdTgBOzIcPEFFpk-SxU` (with a share picture and card tags; before it: `5tTcD87y_alqRMRHfq3LxcNAVu-5tP2GFoxt39stB0k`) | `overlord.ar.io` (the root record) |

`live-records.mjs` reads the name's records from Solana in Node, where the public endpoint allows the listing a browser
is refused. Run every few minutes on a server and served as `arns-mint.json`'s `recordsLive`, it keeps the page's
slots left and its list of names current; without it the page uses `arns-records.json` beside it.
