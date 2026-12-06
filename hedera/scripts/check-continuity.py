#!/usr/bin/env python3
"""check-continuity.py: check the Continuity claims of this repository against git, and optionally against Hedera.

The Continuity track asks for a clear line between what existed before the event and what is new, backed by the
commit history. This script reads that line from git and fails when a document says something git does not show.

  python3 -I hedera/scripts/check-continuity.py            # git only, no network
  python3 -I hedera/scripts/check-continuity.py --live     # also read creation times from the Hedera mirror node

What it checks:
  1. the tag pre-hackathon exists, and which commits it holds;
  2. the commits after the tag: how many, on which UTC days, by whom, and how large the largest ones are;
  3. the baseline folders: which of their files changed after the tag, and that no contract source did;
  4. the bridge import commit: every imported file equals the hash recorded in PROVENANCE.sha256, and the commit
     touches nothing outside the import;
  5. every commit hash cited in the Continuity documents resolves in this repository and sits on the side of the
     tag the document says it does;
  6. when the origin repositories are present on this machine, that the imported files equal the origin commits;
  7. with --live, that the Hedera accounts, topic, token and contracts were created after the tag commit.

It reads git and, with --live, sends GET requests to the public testnet mirror node. It writes nothing and signs
nothing. Exit status 0 means every check passed; 1 means at least one failed.
"""
import datetime
import hashlib
import json
import os
import re
import subprocess
import sys
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
TAG = "pre-hackathon"
BRIDGE_IMPORT = "38cb090"
BRIDGE_DIR = "bridge/drawbridge"
MIRROR = "https://testnet.mirrornode.hedera.com/api/v1"

# Baseline folders, with the origin repository, commit and folder each one is said to come from (PREEXISTING.md).
BASELINE = [
    ("contracts/inft4", "~/DeltaVerse-inft4-final", "1e483d9", "deploy/iNFT4"),
    ("contracts/artifacts/create3d", "~/DeltaVerse-inft4-final", "1e483d9", "deploy/artifacts/create3d"),
    ("contracts/create3d", "~/DeltaVerse", "5adc91d", "contracts-evm/create3d"),
    ("contracts/erc8004-legacy", "~/mindX", "2e60dd9", "daio/contracts/agenticplace/evm"),
]
BRIDGE_ORIGIN = ("~/DeltaVerse", "a26e000", "contracts-evm/drawbridge")

# Commits of other repositories that the documents cite as origins. They are not expected to resolve here.
ORIGIN_HASHES = {"1e483d9", "5adc91d", "2e60dd9", "a26e000", "a9f58ed", "d127b0b", "93cf215", "b5f1057", "d153b04",
                 "8b1fccd", "70f0ce6", "cca018e"}

# Documents whose cited commits are checked.
DOCS = ["PREEXISTING.md", "AI_ATTRIBUTION.md", "docs/project/TRACK_HEDERA_CONTINUITY.md"]

# Hedera testnet entities named in the Continuity documents: (kind, id, what it is).
LIVE = [
    ("accounts", "0.0.11711769", "agent-8004's account"),
    ("topics", "0.0.11711903", "the agent's ledger topic (Consensus Service)"),
    ("tokens", "0.0.11740529", "hbarPAI (Token Service)"),
    ("contracts", "0xa5A2581d564248801cc5e06DbB764c99c170320A", "Create3d"),
    ("contracts", "0xb2fb2F2bfA5B69DF50eb267c815506dbf189A953", "iNFT_7857"),
    ("contracts", "0xD29ed2D0153711Fc086B9A522d8EA5DCb3AA9Aa6", "THOT_v1"),
    ("contracts", "0x7Da6A164D9B2ED2Fbc9841947C9e90FF4CFaf4DD", "Agency"),
    ("contracts", "0xB326b72FCC6C241A80DB92B67DBe361E4858b788", "ERC6551Registry"),
    ("contracts", "0x9f8D1B97AD9A02AaAAE587404a1ef6927c311678", "iNFTAccount"),
    ("contracts", "0xA3c0B8D9d9f4F68f3b62739E47b282c5208CDFaa", "Drawbridge"),
    ("contracts", "0xeD02b6f99C2BA04EDf4A5c947B3D468B47De59aE", "hbarPAI adapter contract"),
    ("contracts", "0x7c5219e87e50050cd9465ee0cb89697e95fc16f3", "SaucerSwap V2 pool hbarPAI/WHBAR"),
]

failures = []


def git(*args, repo=ROOT, check=True, binary=False):
    out = subprocess.run(["git", "-C", repo, *args], capture_output=True)
    if check and out.returncode != 0:
        raise RuntimeError("git %s: %s" % (" ".join(args), out.stderr.decode().strip()))
    return out.stdout if binary else out.stdout.decode()


def ok(text):
    print("  ok    " + text)


def note(text):
    print("  note  " + text)


def fail(text):
    failures.append(text)
    print("  FAIL  " + text)


def utc(ts):
    return datetime.datetime.fromtimestamp(int(ts), datetime.timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")


def resolves(h, repo=ROOT):
    return subprocess.run(["git", "-C", repo, "cat-file", "-e", h + "^{commit}"], capture_output=True).returncode == 0


def is_ancestor(a, b):
    return subprocess.run(["git", "-C", ROOT, "merge-base", "--is-ancestor", a, b]).returncode == 0


def blobs(repo, commit, folder):
    """Map of path inside the folder to git blob id, at a commit."""
    out = {}
    for line in git("ls-tree", "-r", commit, folder, repo=repo).splitlines():
        meta, path = line.split("\t", 1)
        out[path[len(folder) + 1:]] = meta.split()[2]
    return out


def check_tag():
    print("1. The tag %s" % TAG)
    if not resolves(TAG):
        fail("the tag %s does not exist" % TAG)
        return None
    rows = git("log", "--reverse", "--format=%h %ct %s", TAG).splitlines()
    for row in rows:
        h, ts, subject = row.split(" ", 2)
        print("        %s  %s  %s" % (h, utc(ts), subject))
    tag_ts = int(rows[-1].split(" ", 2)[1])
    ok("the tag holds %d commits; the last one is dated %s" % (len(rows), utc(tag_ts)))
    return tag_ts


def check_history():
    print("2. Commits after the tag")
    rows = git("log", "--format=%h|%ct|%an|%s", TAG + "..HEAD").splitlines()
    days, authors = {}, {}
    for row in rows:
        _, ts, author, _ = row.split("|", 3)
        day = utc(ts)[:10]
        days[day] = days.get(day, 0) + 1
        authors[author] = authors.get(author, 0) + 1
    ok("%d commits after the tag, by %s" % (len(rows), ", ".join("%s (%d)" % kv for kv in sorted(authors.items()))))
    for day in sorted(days):
        print("        %s  %3d commits" % (day, days[day]))
    if len(rows) < 20:
        fail("fewer than 20 commits after the tag: the history is not steady")

    sizes, current, total = [], None, 0
    for line in git("log", "--shortstat", "--format=@%h %s", TAG + "..HEAD").splitlines():
        if line.startswith("@"):
            current = line[1:]
        elif "changed" in line:
            m = re.search(r"(\d+) insertion", line)
            n = int(m.group(1)) if m else 0
            sizes.append((n, current))
            total += n
    sizes.sort(reverse=True)
    print("        largest commits by lines added (of %d added in all):" % total)
    for n, subject in sizes[:5]:
        print("        %6d  %4.1f%%  %s" % (n, 100.0 * n / max(total, 1), subject[:96]))
    if sizes and sizes[0][0] > total / 2:
        fail("one commit adds more than half of all new lines")
    else:
        ok("no single commit adds more than half of the new lines")

    footers = git("log", "--format=%B%x00", TAG + "..HEAD").split("\x00")
    signed = sum(1 for body in footers if "Professor Codephreak" in body)
    ok("%d of %d commit messages carry the team's footer" % (signed, len(rows)))


def check_baseline():
    print("3. The baseline folders since the tag")
    for folder, _, _, _ in BASELINE:
        changed = [l for l in git("diff", "--name-status", TAG + "..HEAD", "--", folder).splitlines() if l]
        if changed:
            note("%s: %d files changed or added after the tag (new work on old code)" % (folder, len(changed)))
            for line in changed:
                print("          " + line.replace("\t", "  "))
        else:
            ok("%s: unchanged since the tag" % folder)
    # A file added after the tag is new work beside the baseline; only an edit, rename or removal of a baseline file fails.
    added = git("diff", "--name-only", "--diff-filter=A", TAG + "..HEAD", "--", "contracts/inft4/src", "contracts/create3d/src").strip()
    if added:
        note("contract sources added after the tag (new work, listed in PREEXISTING.md): " + added.replace("\n", ", "))
    src = git("diff", "--name-only", "--diff-filter=a", TAG + "..HEAD", "--", "contracts/inft4/src", "contracts/create3d/src").strip()
    if src:
        fail("a baseline contract source changed after the tag: " + src.replace("\n", ", "))
    else:
        ok("no contract source under contracts/inft4/src or contracts/create3d/src changed after the tag")


def check_bridge_import():
    print("4. The bridge import commit %s" % BRIDGE_IMPORT)
    if not resolves(BRIDGE_IMPORT):
        fail("commit %s does not exist" % BRIDGE_IMPORT)
        return
    if not is_ancestor(TAG, BRIDGE_IMPORT):
        fail("commit %s is not after the tag" % BRIDGE_IMPORT)
    names = [n for n in git("show", "--name-only", "--format=", BRIDGE_IMPORT).splitlines() if n]
    outside = [n for n in names if not n.startswith(BRIDGE_DIR + "/")]
    note("the commit also touches, outside %s: %s" % (BRIDGE_DIR, ", ".join(outside) or "nothing"))
    code_outside = [n for n in outside if not (n.endswith(".md") or n.endswith(".log"))]
    if code_outside:
        fail("the import commit carries code outside the import: " + ", ".join(code_outside))
    listed = {}
    for line in git("show", "%s:%s/PROVENANCE.sha256" % (BRIDGE_IMPORT, BRIDGE_DIR)).splitlines():
        digest, path = line.split(None, 1)
        listed[path.strip().lstrip("./")] = digest
    listed.pop("PROVENANCE.sha256", None)  # the list cannot hold its own hash
    bad = []
    for path, digest in sorted(listed.items()):
        data = git("show", "%s:%s/%s" % (BRIDGE_IMPORT, BRIDGE_DIR, path), binary=True)
        if hashlib.sha256(data).hexdigest() != digest:
            bad.append(path)
    if bad:
        fail("files that differ from PROVENANCE.sha256 at the import: " + ", ".join(bad))
    else:
        ok("%d imported files equal their recorded sha256 at the import commit" % len(listed))
    added = sorted(n[len(BRIDGE_DIR) + 1:] for n in names if n.startswith(BRIDGE_DIR + "/")
                   and n[len(BRIDGE_DIR) + 1:] not in listed)
    note("files in the import that are not from the origin: " + ", ".join(added))

    repo, commit, folder = BRIDGE_ORIGIN
    repo = os.path.expanduser(repo)
    if os.path.isdir(repo) and resolves(commit, repo):
        origin = blobs(repo, commit, folder)
        ours = blobs(ROOT, BRIDGE_IMPORT, BRIDGE_DIR)
        differ = [p for p in listed if origin.get(p) != ours.get(p)]
        if differ:
            fail("imported bridge files that differ from %s %s: %s" % (repo, commit, ", ".join(differ)))
        else:
            ok("the %d imported files equal %s at %s" % (len(listed), folder, commit))
    else:
        note("origin repository %s is not on this machine; the comparison with the origin is skipped" % repo)

    later = [l for l in git("log", "--format=%h", BRIDGE_IMPORT + "..HEAD", "--", BRIDGE_DIR).splitlines() if l]
    note("%d later commits change %s; each is new work" % (len(later), BRIDGE_DIR))


def check_origins():
    print("5. The baseline against its origin commits (only where the origin repository is on this machine)")
    base = git("log", "--reverse", "--format=%h", TAG).splitlines()[0]
    for folder, repo, commit, origin_folder in BASELINE:
        repo_path = os.path.expanduser(repo)
        if not (os.path.isdir(repo_path) and resolves(commit, repo_path)):
            note("%s: origin %s %s is not on this machine; skipped" % (folder, repo, commit))
            continue
        origin = blobs(repo_path, commit, origin_folder)
        ours = blobs(ROOT, base, folder)
        differ = sorted(p for p in ours if origin.get(p) != ours[p])
        left_out = sorted(p for p in origin if p not in ours)
        if differ:
            fail("%s: %d files differ from %s %s: %s" % (folder, len(differ), repo, commit, ", ".join(differ[:6])))
        else:
            ok("%s: all %d files equal %s at %s (%d origin files were left out)"
               % (folder, len(ours), origin_folder, commit, len(left_out)))


def check_cited():
    print("6. Commit hashes cited in the Continuity documents")
    base_commits = set(git("log", "--format=%h", TAG).split())
    for doc in DOCS + ["README.md"]:
        path = os.path.join(ROOT, doc)
        if not os.path.exists(path):
            note("%s does not exist yet" % doc)
            continue
        text = open(path, encoding="utf-8").read()
        if doc == "README.md":
            start = text.find("## Pre-existing vs new")
            end = text.find("\n## ", start + 1)
            text = text[start:end] if start >= 0 else ""
        cited = sorted(set(re.findall(r"`([0-9a-f]{7})`", text)))
        after = before = other = 0
        for h in cited:
            if h in ORIGIN_HASHES:
                other += 1
            elif not resolves(h):
                fail("%s cites %s, which is not a commit of this repository" % (doc, h))
            elif h in base_commits:
                before += 1
            elif is_ancestor(TAG, h) and is_ancestor(h, "HEAD"):
                after += 1
            else:
                fail("%s cites %s, which is not on this branch" % (doc, h))
        ok("%s: %d cited commits are after the tag, %d are in the baseline, %d are origin commits of other repositories"
           % (doc, after, before, other))


def check_live(tag_ts):
    print("7. Hedera testnet: created after the tag commit (read from the mirror node)")
    for kind, ident, what in LIVE:
        try:
            req = urllib.request.Request("%s/%s/%s" % (MIRROR, kind, ident), headers={"User-Agent": "continuity-check"})
            with urllib.request.urlopen(req, timeout=20) as resp:
                data = json.load(resp)
        except Exception as exc:  # the network is outside this repository's control
            fail("%s %s: the mirror node did not answer (%s)" % (what, ident, exc))
            continue
        created = data.get("created_timestamp")
        if not created:
            fail("%s %s: the mirror node gives no creation time" % (what, ident))
            continue
        seconds = int(created.split(".")[0])
        line = "%s, %s: created %s" % (what, data.get("contract_id") or ident, utc(seconds))
        if tag_ts is not None and seconds <= tag_ts:
            fail(line + ", which is before the tag commit")
        else:
            ok(line)


def main():
    print("Continuity check of %s at %s" % (os.path.basename(ROOT), git("rev-parse", "--short", "HEAD").strip()))
    print("Run %s" % datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC"))
    tag_ts = check_tag()
    if tag_ts is None:
        return 1
    check_history()
    check_baseline()
    check_bridge_import()
    check_origins()
    check_cited()
    if "--live" in sys.argv[1:]:
        check_live(tag_ts)
    else:
        print("7. Hedera testnet: skipped (run with --live to read creation times from the mirror node)")
    print()
    if failures:
        print("RESULT: %d check(s) failed" % len(failures))
        for text in failures:
            print("  - " + text)
        return 1
    print("RESULT: every check passed")
    return 0


if __name__ == "__main__":
    sys.exit(main())
