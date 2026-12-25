#!/usr/bin/env python3
"""Writes the quarterly agenda of the 100 year plan.

    python3 docs/project/100yearplan/build.py

Plan years 2027 to 2126 (400 quarters, 1200 steps, 100 annual goals), then
2127 as the closing year (4 quarters, 12 steps, 1 goal): the year the first
names, minted in 2027, reach the end of their 100 years.

Every date is computed here, never typed: mindx.eth's expiry read on
2026-12-16, ENS's 365-day year, and the minter's TERM of 36500 days.
Edit this file and run it again; do not edit the .md files it writes.
"""
import datetime as dt
from pathlib import Path

OUT = Path(__file__).resolve().parent

# Read on Ethereum, 2026-12-16 and 2026-12-17 UTC
PAID_UNTIL = dt.date(2032, 12, 14)          # getExpiry(keccak("mindx")) = 1986613403
TERM_DAYS = 36500                          # SovereignNames TERM = 3153600000 s
YEAR = 365                                 # ENS counts a year as 365 days
STEP_YEARS = 6                             # ENS's lowest price per year starts at 6 years
STEP_SECONDS = STEP_YEARS * YEAR * 86400   # 189216000
TARGET = dt.date(2128, 11, 21)             # the 100 year renewal date of the 68.3% rule
FIRST, LAST_PLAN, CLOSING = 2027, 2126, 2127

REG = "0xf60aba43e1f7f3dab1186ff03b561401c9df85e2"        # ENS .eth registry
REGISTRAR = "0xd6d8369e55c94ae8afa714e6cf7ab5be54d5cc81"  # ENS .eth registrar
ORACLE = "0x76F29609A363a8A1a2a6abe2e859C0F8916Af469"     # its price contract
USDC = "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48"
MINTER = "0xA9E475Bee8487eFcA94f68A61ebE9A93330fCC7b"     # SovereignNames, planned address
NAMES = "0xD5821d21e2cF4d1B1819aCED75114d195eFb8335"      # mindx.eth's names registry
HOLDER = "0x66604f48ef245f60C5E0cF8f94446cd6832f0666"     # mindx.eth holder: the 666 wallet, read from ETHRegistry.findOwner("mindx") on 2026-12-25; it signed the nine steps


def renewal_number(year):
    """Every 5th plan year: 2031, 2036 ... 2126, twenty in all."""
    n = year - (FIRST - 1)
    return n // 5 if year <= LAST_PLAN and n % 5 == 0 else 0


def floor_expiry(after_k):
    """mindx.eth's expiry from the scheduled renewals alone."""
    return PAID_UNTIL + dt.timedelta(days=after_k * STEP_YEARS * YEAR)


def renewals_done(year, quarter=4):
    """Scheduled renewals done by the end of this quarter (they fall in Q4)."""
    k = 0
    for y in range(FIRST, min(year, LAST_PLAN) + 1):
        if renewal_number(y) and (y < year or quarter == 4):
            k = renewal_number(y)
    return k


def needed_for(year):
    """mindx.eth must last this long to cover every name sold by the end of `year`."""
    return dt.date(year, 12, 31) + dt.timedelta(days=TERM_DAYS)


# --- the ten-year cycles -------------------------------------------------

DECADES = [
    ("Launch, and cover every name for its 100 years",
     "Open sales, apply the 68.3% rule by hand until mindx.eth is paid to the 100 year renewal date, and make the minter page independent of our server."),
    ("Make renewal independent of the operator",
     "Decide on the century fund and the renewal desk, and if approved, have them reviewed and running, so the rule holds without anyone being trusted."),
    ("Prove the record",
     "Show that the names and their owners can be rebuilt from the Arweave records alone, and that the chain agrees with them."),
    ("A second generation of keepers",
     "Hand the operator's duties to people who did not start the project, with written procedures that need no memory of it."),
    ("The halfway point",
     "Names sold in 2027 are halfway through their term. Reprice the plan in that decade's money and check every assumption against the chain."),
    ("Keep up with Ethereum",
     "Whatever Ethereum, ENS and Arweave have become, keep the page, the reads and the renewals working on them."),
    ("Ready for change in the registry",
     "Rehearse what happens if ENS moves to new contracts, and make sure paid years and names follow."),
    ("Plan the first endings",
     "Decide and publish what happens when the first names reach 100 years: extension through the renewal desk, or release."),
    ("The final stretch",
     "Keep the rule, tell owners well ahead when their names end, and get the closing records ready."),
    ("The century",
     "The last scheduled renewal, the 100th annual goal, and the handover of everything to whoever keeps it next."),
]

# The third-quarter subject, by the plan year's place in its decade (1..10).
THEMES = {
    1: ("Key custody drill",
        "the keys behind mindx.eth",
        ["Check where the mindx.eth key and its backups are, and who can reach them.",
         "Restore the key from backup on a machine that is not connected to the internet, and sign a test message.",
         "Write down the result and what changes, without writing any secret."],
        [f"Compare the address from the restored key with the holder of mindx.eth: `cast call {REG} \"findOwner(string)(address)\" mindx`.",
         "`cast wallet sign --no-hash` over a dated test message from the restored key; check it with `cast wallet verify` against the holder's address.",
         "Commit a dated note in this repository: who took part, when, which backup, pass or fail. No key, seed or password in any file."]),
    2: ("Nodes and gateways",
        "the Ethereum nodes and Arweave gateways the page and the checks depend on",
        ["Test every Ethereum node and Arweave gateway in the page's settings.",
         "Drop the ones that are gone and add working ones run by other people.",
         "Publish the new list so the page and the checks use it."],
        ["For each Ethereum node: `cast block-number --rpc-url <node>` and `cast chain-id` must give 1 and a block less than a minute old.",
         "For each gateway: fetch the newest yearly record by its Arweave id and compare its sha256 with the value kept in this repository.",
         "Update the node list in the page's settings file and in this repository. If the page is on Arweave, the new list goes out with the next upload (year 5 of each decade)."]),
    3: ("ENS watch",
        "ENS's contracts, prices and rules",
        ["Read ENS's announcements and governance decisions since the last check.",
         "Read the price and the registrar on the chain and compare them with the plan.",
         "Update the cost table in the plan if anything changed."],
        ["Check docs.ens.domains/learn/deployments and the ENS DAO's executed proposals for changes to the .eth registrar, the registry or the price contract.",
         f"`cast call {REGISTRAR} \"getRenewPrice(string,uint64,address)(uint256)\" mindx {STEP_SECONDS} {USDC}`; also `GRACE_PERIOD()(uint64)` (2419200 s, 28 days, in 2026) and the registry's `isEmancipated()(bool)`.",
         "If the registrar or price contract has moved, record both addresses, the transaction that moved them, and whether paid years carried over (the expiry of mindx.eth before and after)."]),
    4: ("Payment token watch",
        "the tokens ENS accepts and the route from ETH to them",
        ["Check that ENS still accepts the token the reserve is held in.",
         "Check the route from ETH to that token, and its cost.",
         "If needed, move the reserve to a token ENS accepts."],
        [f"`cast call {ORACLE} \"isPaymentToken(address)(bool)\" {USDC}`, and the same for DAI. If neither, read the new list from the price contract.",
         "Quote a small ETH to USDC trade on two independent exchanges and compare with an independent price feed; record the difference.",
         "Move the reserve only to a token the price contract accepts; one transaction, recorded with the others in the plan's renewal table."]),
    5: ("The minter page on Arweave",
        "the page where names are minted and managed",
        ["Check that the page on Arweave still loads, reads the chain and lets a wallet sign.",
         "Upload a new version with the current node list and any needed fixes.",
         "Point the ArNS name at it and record its fingerprint here."],
        ["Open the page from three gateways with a fresh browser profile; read `quote(\"test\")` through it and compare with `cast call` on the minter.",
         "Build the page with full addresses for every link, upload as one manifest, and keep the Arweave transaction id.",
         "Set the ArNS name to the new manifest; commit the manifest id and the sha256 of every file to this repository."]),
    6: ("Security review",
        "the contracts, keys and procedures",
        ["Run the full test suite against a copy of Ethereum as it is now.",
         "Review any contract that changed or is about to, with an outside reviewer if money depends on it.",
         "Fix, record, or accept each finding in writing."],
        [f"`forge test` in ens/contracts with a fork of the current block; the minter at {MINTER} must still read `locked()` true and `quote` must agree with the prices set.",
         "Any new contract (century fund, renewal desk, a replacement) gets an outside review before it holds money; publish the report.",
         "Each finding gets a line: what, severity, decision, commit. Nothing is closed without a test that shows it."]),
    7: ("Terms for buyers",
        "what buyers are told",
        ["Read the names page and the terms as a buyer would.",
         "Check that every date on it is read from the chain, not typed.",
         "Correct the wording if it promises more than the chain shows."],
        [f"The page must show mindx.eth's expiry from `getExpiry` on {REG}, and the name's own expiry from `getExpiry` on {NAMES}.",
         "Search the page and the plan for typed dates and for the word \"guaranteed\"; the allowed claim is \"paid for 100 years, and checkable\".",
         "Publish changed terms with a date; store the old and new text in the next yearly record on Arweave."]),
    8: ("Succession",
        "who carries on if the operator cannot",
        ["Name who takes over each duty if the operator cannot act.",
         "Check that they can find the procedures and do a renewal on their own.",
         "Update the written handover."],
        ["List each duty (redeem, renew, record, page, keys) with a first and a second person; no single person may be the only one.",
         "The successor renews mindx.eth by the smallest amount ENS allows on a copy of Ethereum, following only the written procedure, with no help.",
         "Commit the handover document; record where the key's recovery instructions are, without the secret itself."]),
    9: ("Restore drill",
        "the records on Arweave",
        ["Rebuild the list of names from the Arweave records alone.",
         "Compare it with the chain.",
         "Record any difference and fix its cause."],
        ["Fetch every yearly record by id, check each one's sha256 against the `prev` value in the next, and check each signature against the holder of mindx.eth.",
         f"For a random sample of 100 names, or all if fewer, compare owner and expiry from the record with `findOwner(label)` and `getExpiry` on {NAMES} at the record's block.",
         "A difference is either a missed event in the export or a fault in the record; fix the export and write the explanation into the next record."]),
    10: ("Decade review",
         "the plan itself",
         ["Read the plan from the start and mark what is no longer true.",
          "Reprice it in today's money and today's ENS prices.",
          "Publish the revised plan and the next decade's focus."],
         ["Compare each number in the plan with its source on the chain or the site it names, and record the old and new values.",
          f"Recompute the cost of the next 6 years (`getRenewPrice`, label mindx, {STEP_SECONDS} s) and of keeping the rule for the next 10 years.",
          "Commit the revised plan, store it on Arweave with the next yearly record, and regenerate this agenda with build.py."]),
}


def fmt(d):
    return d.isoformat()


# --- one quarter at a time -----------------------------------------------

def q1(year):
    if year == FIRST:
        return dict(
            title="Launch the names",
            what="Open sales of names under mindx.eth. The operator signs every transaction from the mindx.eth wallet; nobody else holds its key.",
            tech=f"The 9 launch transactions on the gated launch page, signed by {HOLDER}: registry, registrar, prices, payee, reserve, parent, attach, open, lock. The minter is planned at {MINTER}.",
            steps=[
                ("Deploy and attach",
                 "Place the minter on Ethereum and connect it to mindx.eth's names registry.",
                 "Launch transactions 1 to 7, each checked against the rehearsed list before signing; then mindx.eth mints the first name."),
                ("Publish the sources",
                 "Make the minter's source code readable by anyone, so buyers can check it.",
                 "With the operator's OK, `python3 deploy/verify_sources.py names:1`, then read the result back from Sourcify."),
                ("Open and lock",
                 "Start sales and give up, for good, the power to change the rules of sale.",
                 "Transaction 8 opens sales and 9 locks them; afterwards `locked()` must read true and `quote(\"test\")` must show `isOpen`."),
            ])
    prev = year - 1
    return dict(
        title=f"Record {prev} on Arweave",
        what=f"Store the list of names as it stood at the end of {prev} on Arweave, so it survives even if our servers do not.",
        tech=f"Phase 5 of the plan. Until the export script is approved and built, the list is made by hand from the registry's events.",
        steps=[
            ("Export",
             f"Make the list of every name at the last block of {prev}: label, owner, sovereign or not, expiry.",
             f"Find the last block of {prev} by timestamp; read every `LabelRegistered`, `LabelUnregistered`, `ExpiryUpdated` and ERC-1155 transfer event on {NAMES} up to it, then `findOwner(label)` and `getExpiry` for each name at that block."),
            ("Seal",
             "Link it to last year's record and sign it with mindx.eth, so a missing or altered year shows.",
             f"Write `mindx-names-{prev}.json` with `prev` set to the sha256 of the {prev - 1} record (none for the first); sign its sha256 from mindx.eth (EIP-191)."),
            ("Store and record",
             "Upload it once to Arweave and keep its address here.",
             f"Upload with tags `App-Name: mindx-names-record` and `Year: {prev}`; commit the Arweave id and sha256 to this repository and fetch it back through two gateways."),
        ])


def q2(year):
    met_note = (f"until mindx.eth is paid to {fmt(TARGET)} (or later, as sales move the date), then the share decided in phase 0 (10% suggested)")
    return dict(
        title="Account for the year's revenue",
        what=f"Take the minter's earnings and set 68.3% aside for mindx.eth {met_note}.",
        tech=f"Phase 1, by hand, then phase 2. The minter holds payments until `redeem()`; the controller or the payee may call it, and all of it goes to the payee.",
        steps=[
            ("Redeem",
             "Collect what the minter holds and note the amount.",
             f"`redeem()` on {MINTER}; the amount is in the transaction's event and in the payee's balance change. Write it with the date and transaction."),
            ("Set aside",
             "Keep the share for mindx.eth apart and change it into a token ENS accepts.",
             f"68.3% (or the later share) of the amount, swapped to USDC with a price check against an independent feed; held at an address used only for renewals."),
            ("Renew if due",
             "If the reserve covers 6 more years and mindx.eth is not yet paid far enough, renew now rather than wait for the schedule.",
             f"If the reserve ≥ `getRenewPrice(\"mindx\", {STEP_SECONDS}, USDC)`: `approve` USDC to {REGISTRAR}, then `renew(\"mindx\", {STEP_SECONDS}, USDC, 0x0)`. Add a line to the plan's renewal table."),
        ])


def q3(year):
    pos = (year - FIRST) % 10 + 1
    name, subject, d, t = THEMES[pos]
    if year == FIRST:
        name, subject = "Minter page on Arweave", "the page where names are minted"
        d = ["Make the minter page stand alone: no link or file that needs our server.",
             "Upload it to Arweave, after the contract is on Ethereum.",
             "Point a name at it and record its fingerprint here."]
        t = ["Bundle viem with the page, use full addresses for links, and replace the single node with a list the visitor can change.",
             "Upload page, script, style, viem and settings as one manifest; minting, sovereign names and managing a name must work with no server.",
             "Set the ArNS name; commit the manifest id and every file's sha256."]
    if year == FIRST + 1:
        name, subject = "Decide on phases 3 to 5", "the parts of the plan not yet built"
        d = ["Decide whether to build the century fund, the renewal desk and the record export.",
             "Decide the share of revenue after the 100 year renewal date is met.",
             "Record the decisions in the plan."]
        t = ["For each: cost, who reviews it, what it replaces; nothing is built without the operator's word.",
             "Phase 0's open item; 10% suggested; keeping the rule costs about $27 every 5 years at 2026 prices.",
             "Commit the decisions to the plan with the date; regenerate this agenda if they change it."]
    return dict(title=name, what=f"Check and look after {subject}.",
                tech=f"The third-quarter subject for year {pos} of each decade.",
                steps=list(zip(["Check", "Act", "Record"], d, t)))


def q4(year):
    k = renewal_number(year)
    if k:
        before, after = floor_expiry(k - 1), floor_expiry(k)
        return dict(
            title=f"Scheduled renewal {k} of 20",
            what=(f"Renew mindx.eth by 6 years, whatever sales have been. This alone takes it from at least {fmt(before)} to at least {fmt(after)}."),
            tech=(f"One of 20 renewals, one every 5th plan year, 120 years in all. Paid from the reserve; if the reserve is short, by the operator, or by anyone: renewal needs no permission."),
            steps=[
                ("Quote and fund",
                 "Find today's price for 6 years and make sure the renewal address holds it.",
                 f"`getRenewPrice(\"mindx\", {STEP_SECONDS}, USDC)` on {REGISTRAR} (27.000071 USDC on 2026-12-17); hold that much plus 1%."),
                ("Renew",
                 "Pay ENS for 6 more years of mindx.eth.",
                 f"`approve(USDC → {REGISTRAR}, price)`, then `renew(\"mindx\", {STEP_SECONDS}, USDC, 0x0)`: two transactions, gas set from an estimate plus a fifth."),
                ("Check and publish",
                 "Read the new date from the chain and show it to everyone.",
                 f"`getExpiry(keccak(\"mindx\"))` on {REG} must have grown by exactly {STEP_SECONDS} s; add a line to the plan's renewal table and put the date on the names page."),
            ])
    need = needed_for(year + 1)
    floor = floor_expiry(renewals_done(year))
    gap = (need - floor).days
    cover = ("The scheduled renewals alone already cover it." if gap <= 0 else
             f"The scheduled renewals alone reach {fmt(floor)}, {gap / YEAR:.1f} years short of that; the 68.3% renewals close the gap and the schedule then keeps ahead, gaining a year every 5 years.")
    if year == CLOSING:
        return dict(
            title="Close the century",
            what="The first names, minted in 2027, are at the end of their 100 years. Close the plan's account and hand it on.",
            tech="No scheduled renewal remains; whoever keeps mindx.eth next decides what follows.",
            steps=[
                ("Account",
                 "Set out what came in over the century, what went to mindx.eth, and the date it is now paid until.",
                 f"Sum every `redeem` and every `renew` from the plan's renewal table; read `getExpiry(keccak(\"mindx\"))` on {REG}."),
                ("Record",
                 "Store the closing account and the full renewal history on Arweave.",
                 "One upload, linked to the 2126 record, signed by mindx.eth; its id committed to this repository."),
                ("Hand on",
                 "Give the keys, the procedures and this repository to whoever keeps the names next, or announce the end of sales.",
                 "A signed statement from mindx.eth naming the successor's address, or a final `setPayee` and written notice."),
            ])
    return dict(
        title="Check the rule and set next year's goal",
        what=f"Make sure mindx.eth is paid at least as long as the newest name, and plan {year + 1}.",
        tech=f"Names sold by the end of {year + 1} need mindx.eth to last until {fmt(need)}. {cover}",
        steps=[
            ("Read",
             "Read the dates that matter from the chain.",
             f"`getExpiry(keccak(\"mindx\"))` on {REG}; and `getExpiry` of the newest name on {NAMES}."),
            ("Compare",
             "Check that mindx.eth outlasts every name, with a year to spare.",
             f"mindx.eth's expiry must be after {fmt(need)}. If not, renew from the reserve now (approve, then `renew`) and do not wait for the schedule."),
            ("Plan",
             f"Write {year + 1}'s goal and the four actions.",
             "Commit the year's line to the plan's renewal table, check next year's entry in this agenda, and regenerate it if anything changed."),
        ])


# --- the year and its goal -----------------------------------------------

def goal(year):
    n = year - (FIRST - 1)
    k = renewal_number(year)
    if year == FIRST:
        return "Launch the names and open sales, put the minter page on Arweave, and start the 68.3% rule."
    if year == FIRST + 1:
        return (f"Reach the 100 year renewal date ({fmt(TARGET)}) from revenue, and decide on phases 3 to 5.")
    if year == CLOSING:
        return "The first names reach their 100 years: close the account, record it, and hand on."
    theme = THEMES[(year - FIRST) % 10 + 1][0]
    theme = theme[0].lower() + theme[1:] if not theme.startswith(("ENS", "Minter")) else theme
    parts = []
    if k:
        parts.append(f"renew mindx.eth to at least {fmt(floor_expiry(k))} (renewal {k} of 20)")
    else:
        parts.append(f"keep mindx.eth paid past {fmt(needed_for(year + 1))}")
    parts.append(f"record {year - 1} on Arweave")
    parts.append(theme)
    s = ", ".join(parts)
    return s[0].upper() + s[1:] + "."


def quarter_md(year, qn, q):
    out = [f"#### {year} Q{qn} · {q['title']}", "",
           f"**What.** {q['what']}", "", f"**Technical.** {q['tech']}", ""]
    for i, (name, d, t) in enumerate(q["steps"], 1):
        out += [f"{i}. **{name}.** {d}", f"   *Technical:* {t}"]
    out.append("")
    return out


def year_md(year):
    n = year - (FIRST - 1)
    label = f"plan year {n}" if year <= LAST_PLAN else "the closing year"
    qs = [q1(year), q2(year), q3(year), q4(year)]
    out = [f"### {year} · {label}", "", f"**Goal {n}.** {goal(year)}", "",
           "**The year in brief.** " + " · ".join(f"Q{i} {q['title']}" for i, q in enumerate(qs, 1)) + ".", ""]
    for i, q in enumerate(qs, 1):
        out += quarter_md(year, i, q)
    return out


def decade_of(year):
    return min((year - FIRST) // 10, 9)


def main():
    files = []
    for d in range(10):
        start = FIRST + 10 * d
        end = start + 9 if d < 9 else CLOSING
        title, focus = DECADES[d]
        name = f"{start}-{end}.md"
        lines = [f"# The 100 year plan, {start} to {end}: {title}", "",
                 "Written by `build.py` in this folder. Do not edit; change `build.py` and run it again.", "",
                 f"**The decade's focus.** {focus}", "",
                 "[The agenda](README.md) · [The plan](../100yearplan.md)", ""]
        for y in range(start, end + 1):
            lines += year_md(y)
        (OUT / name).write_text("\n".join(lines))
        files.append((start, end, title, name))

    q_total = sum(1 for y in range(FIRST, CLOSING + 1) for _ in range(4))
    a = ["# The 100 year plan: the agenda", "",
         "Written by `build.py` in this folder. Do not edit; change `build.py` and run it again.", "",
         "The [plan](../100yearplan.md) says what must hold. This agenda says when each thing is done: **one action each quarter, in three steps**, "
         f"from Q1 {FIRST} to Q4 {CLOSING}. The plan years are {FIRST} to {LAST_PLAN}: 400 quarters, 1,200 steps and 100 annual goals. "
         f"{CLOSING} is the closing year, when the first names reach their 100 years: 4 more quarters, 12 steps and goal 101. "
         f"In all, {q_total} quarters and {q_total * 3} steps. Each step is written twice: what it is, and how it is done.", "",
         "**A roadmap, not built.** Steps that need the century fund, the renewal desk or the record export (phases 3 to 5) are done by hand until the operator approves building them.", "",
         "## The four quarters", "",
         "| Quarter | Action | Its three steps |", "|---|---|---|",
         "| Q1 | Record last year on Arweave | export · seal · store |",
         "| Q2 | Account for the revenue, and apply the 68.3% rule | redeem · set aside · renew if due |",
         "| Q3 | One subject in rotation (below) | check · act · record |",
         "| Q4 | A scheduled renewal every 5th year; otherwise check the rule | quote · renew · publish, or read · compare · plan |", "",
         "**The third-quarter subjects**, by the year's place in its decade:", "",
         "| Year | Subject |", "|---|---|"]
    for pos in range(1, 11):
        a.append(f"| {pos} | {THEMES[pos][0]} |")
    a += ["", "2027 and 2028 differ: launch, the minter page on Arweave, and the decisions on phases 3 to 5.", "",
          "## The 20 scheduled renewals", "",
          "mindx.eth is renewed by **6 years every 5th plan year**: 20 renewals, 120 years in all. It gains a year every 5 years, so once the "
          "68.3% rule has reached the 100 year renewal date, the schedule alone keeps every new name covered. The dates below are the **floor**: "
          "what these renewals give if nothing else is paid. Renewals from the 68.3% rule come on top.", "",
          "| # | Quarter | mindx.eth paid until, at least | At today's price |", "|---|---|---|---|"]
    for y in range(FIRST, LAST_PLAN + 1):
        k = renewal_number(y)
        if k:
            a.append(f"| {k} | {y} Q4 | {fmt(floor_expiry(k))} | 27.00 USDC |")
    a += ["", f"From the schedule alone, mindx.eth reaches the 100 year renewal date ({fmt(TARGET)}) at renewal 16, in 2106. "
          "That is why the 68.3% rule does the catch-up in the first years, and the schedule keeps it.", "",
          "## The 101 annual goals", "",
          "| # | Year | Goal |", "|---|---|---|"]
    for y in range(FIRST, CLOSING + 1):
        start, end, _, name = files[decade_of(y)]
        a.append(f"| {y - FIRST + 1} | [{y}]({name}#{y}--{'plan-year-' + str(y - FIRST + 1) if y <= LAST_PLAN else 'the-closing-year'}) | {goal(y)} |")
    a += ["", "## By decade", "", "| Years | Focus |", "|---|---|"]
    for start, end, title, name in files:
        a.append(f"| [{start} to {end}]({name}) | {title} |")
    a += ["", "## Where the numbers come from", "",
          f"- mindx.eth paid until {fmt(PAID_UNTIL)}: `getExpiry(keccak(\"mindx\"))` on the .eth registry `{REG}`, read 2026-12-17.",
          f"- 6 years = {STEP_SECONDS} seconds, because ENS counts a year as 365 days. The price, 27.000071 USDC, is `getRenewPrice` on the registrar `{REGISTRAR}`, read 2026-12-17.",
          f"- A name lasts {TERM_DAYS} days (the minter's `TERM`), so a name sold at the end of a year needs mindx.eth to last {TERM_DAYS} days beyond it.",
          "- ENS allows 28 days after expiry to renew (`GRACE_PERIOD`, 2419200 s, read 2026-12-17).", ""]
    (OUT / "README.md").write_text("\n".join(a))
    print(f"{q_total} quarters, {q_total * 3} steps, {CLOSING - FIRST + 1} goals, {len(files)} decade files")


if __name__ == "__main__":
    main()
