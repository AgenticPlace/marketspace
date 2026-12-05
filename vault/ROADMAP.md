# The vault and keycreator: roadmap

Written 2026-12-05 (UTC) from the reports of the agents that worked in this folder that day. Their work passed its
own tests but had no second-pass review. The project roadmap is [docs/status/ROADMAP.md](../docs/status/ROADMAP.md);
what the operator must do is in [operator_todo.md](../operator_todo.md).

The code that holds keys and signs (`vault/`) and the scripts that create and seal keys (`keycreator/`).

## Done on 2026-12-05

- keycreator/seal.sh: the keystore password no longer goes on the cast argument list; it is passed as CAST_UNSAFE_PASSWORD in the environment. The name check now matches keycreator.sh (must start with a letter or digit, max 63), so a name starting with '-' cannot be read by cast as an option. The header comment states exactly where the key and password travel.
- vault/signd.py: a body that is not a JSON object, a non-numeric content-length, non-UTF-8 bytes, and a malformed record or signature sent to /verify now get an HTTP 400 or {"ok": false} instead of an unhandled exception. The audit file is created with mode 0600 instead of being chmod-ed after the first write. The docstring now says which requests are audited (/provenance and /sign only).
- vault/agentvault.py: removed the change-history sentence from the signal-forwarding comment and the unused, misleading constant CONTEXT = "agenticplace" (entries are actually stored under agenticplace/<agent>). No behaviour change.
- vault/test_signd_requests.py (new): 5 tests of malformed requests, run in-process with no vault and no key.
- vault/AGENTICPLACE.md: corrected the entry context (agenticplace/<agent>, not agenticplace); listed agentsign.py, signd.py and the new test among the changes from upstream; corrected the provenance statement (3 lines differ, not 2: README.md also carries a local banner; 26 of 29 OK, all of bankon_vault/ and tests/ match, checked 2026-12-05); added the exposure notes the code implies (sealing moment, temp password file in /tmp, signd same-user access and empty-prefix policy, run-with-key child holds the key, upstream tools that put secrets on argv or in env); warned that agentvault sets the parent of BANKON_VAULT_DIR to mode 0700; noted that the 'In the vault now' table dates from 2026-12-03 and that the roadmap records agent-8004 and blox-relayer since (not verified by me, since that needs unlocking the vault); added the 2026-12-05 test results.
- keycreator/README.md: rewrote the exposure note (the key is readable by every local user during the import, not 'only processes on this machine'; the password now goes through the environment; grind.json holds the plaintext key until sealed); documented the --agent step order and the two failure cases; documented the name rule and the VAULT variable; added the 2026-12-05 seal.sh test.
- vault/.gitignore: the comment listing published files now includes agentsign.py, signd.py and test_signd_requests.py (comment only; ignore rules unchanged).

## Open: what remains, and why

- The private key still reaches `cast wallet import` as an argument in keycreator/seal.sh. Not changed: cast 0.3.0 offers no environment variable or file option for it, and the alternative (writing the keystore in Python) changes how signing keystores are produced. Documented and raised as an operator decision.
- keycreator/keycreator.sh was not changed. Two edge cases are documented instead: (1) with --agent the key enters the vault before sealing, so a failed seal leaves an agent without a keystore and a re-run is refused; (2) the 'vault already holds this agent' pre-check (line 33) treats any error, including a vault that cannot unlock, as 'not held', so the grind runs and grind.json is left with the plaintext key when storing then fails.
- The upstream files pinned by PROVENANCE.sha256 (vault/README.md, usage.md, technical.md, test.md, DUPLICATING.md, docs/, manage_credentials.py, manage_custody.py, bankon_vault/) were reviewed but not edited, to keep the provenance check meaningful. Risks in them are recorded in vault/AGENTICPLACE.md: `manage_credentials.py store <id> <value>` takes the secret on the command line (and usage.md line 39 shows exactly that), `load` and routes.py copy provider credentials into os.environ, `manage_custody.py transfer` hands an agent key to node in the env var AGENT_FROM_PK and contains a hard-coded path under ~/agentID, and these tools default to a different store (vault/vault_bankon) than agentvault.py.
- signd design points left as they are and documented: the socket file mode is the only authentication (any process of the same user can request in-scope signatures); a policy file with an empty prefix allows any EIP-191 message; /address and /verify are not rate-limited or audited; the rate limit is per process and in memory.
- I did not verify which agents the live vault holds, the modes of files in bankon-vault/, or anything on chain; all of that requires touching the store.

## Waiting on the operator

Each needs a signature, funds, hosting or a decision. Nothing here is done without an explicit OK.

- Decide how the private key should reach the keystore at sealing time. Today keycreator/seal.sh line 24 passes it as `cast wallet import --private-key <key>`, so for the fraction of a second the import runs any local user can read it from the process list (/proc has no hidepid on this machine). Options: (a) accept it on this single-user machine, as now documented; (b) remount /proc with hidepid=2 (needs root); (c) have me write the keystore in-process from agentvault.py with eth_account so the key never reaches any command line. Option (c) changes how keystores are made, so it needs your go-ahead and a test that cast and forge open the result.
- Keys already sealed with the old seal.sh (agent-8004, blox-relayer, oracle-0ac1e's original keystore) had both key and keystore password on the cast argument list for a moment at creation. If any other user or untrusted process could have been running on this machine at those times, treat those keys as testnet-only (they are) and do not reuse them for mainnet value.
- Run `test/run/hostile-env.sh H8` once (it uses throwaway keys in a temp vault) to confirm the changed seal.sh under the project's own harness; ROADMAP line 362 requires a re-run after any keycreator change. I did not run it because it creates keys.
- Decide whether vault/agentvault.py should keep setting the parent directory of BANKON_VAULT_DIR to mode 0700 (agentvault.py _vault(), `os.chmod(d.parent, 0o700)`). With the default store it is correct; with BANKON_VAULT_DIR=~/store it would close the home directory, and with /tmp/store it crashes. I documented it and left the behaviour alone because every signing path goes through it.
- Decide whether keycreator/with-password.sh should put the temporary password file under $XDG_RUNTIME_DIR or /dev/shm (memory-backed) instead of /tmp (disk; shred is best effort there and a kill -9 leaves the file). Left unchanged because every forge and cast signing run depends on it.
- If the vault's 'In the vault now' table in vault/AGENTICPLACE.md should list agent-8004 and blox-relayer as verified, run `vault/.venv/bin/python vault/agentvault.py list` yourself and confirm; I did not unlock the vault.

## Needed in other folders

- test/vault/: the new keyless request tests live in vault/test_signd_requests.py because I may not edit test/. Whoever owns test/ may move them into test/vault/ next to test_signd.py.
- docs/status/ROADMAP.md line 81 says `signd.py` (10/10); it could add the 5 malformed-request tests (vault/test_signd_requests.py, 5/5) and note that seal.sh now passes the keystore password through the environment.
- test/run/hostile-env.sh H8: consider adding a check that the keystore password is absent from the cast argument list during seal.sh (for example by wrapping cast with a shim that records its arguments).
- operator_todo.md line 10 says the vault supplies secrets so none goes on a command line; it could mention the one exception that remains, the key argument inside keycreator/seal.sh at creation time.
- /tmp/ap-AagkCh, ap-BRyRZF, ap-bvRbAO, ap-jaB2uo, ap-k60khD: five owner-only temp folders created between 10:53 and 11:11 UTC on 2026-12-05, before my first test run, so not mine. The prefix matches test/vault's fixture; if they are leftovers of an interrupted test run by another agent they may hold a throwaway vault and should be removed by whoever made them.

## Tests last run

- Before any change: vault/.venv/bin/python -m pytest test/vault -q -p no:cacheprovider gives 10 passed in 8.81s
- Before any change: flock <lock> vault/.venv/bin/python -m pytest vault/tests -q -p no:cacheprovider gives 46 passed, 1 warning in 7.30s
- After the changes: flock <lock> vault/.venv/bin/python -m pytest vault/test_signd_requests.py test/vault -q -p no:cacheprovider gives 14 passed in 8.65s (5 new + the 10 existing, with test/vault/test_signd.py unmodified). An earlier run of the new file errored in teardown because my own assertion was wrong (the store directory is created on import); I corrected the assertion to check that no .master.key was made.
- keycreator/seal.sh on the public anvil test key (0xf39F...2266) in a scratchpad folder, through the lock gives rc=0 'sealed 0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266'; modes 700/700/600/600/644; grind file shredded; no 64-hex string in output; second run 'refusing to overwrite' rc=1; name '-x' refused rc=2. The scratch folder was removed afterwards.
- (cd vault && sha256sum -c PROVENANCE.sha256) gives 26 OK, 3 FAILED (.gitignore, README.md, requirements.txt: the deliberate local changes; .gitignore and requirements.txt already differed before my edit)
- bash -n keycreator/seal.sh; python -m py_compile vault/agentvault.py vault/signd.py; agentvault.py --help gives all ok
- Not run: test/run/hostile-env.sh (it grinds new keys and runs forge; H8 covers seal.sh) and the upstream vault/tests after my changes (I changed nothing they import).
