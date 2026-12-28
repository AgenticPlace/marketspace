# SPDX-License-Identifier: Apache-2.0
# Copyright (c) 2026 BANKON. All rights preserved.
"""domain_docs.py: the guides to the ar.io names, written from domains.json by build_domains.py.

<name>-docs.html is one name's own guide, in its own look and words, and names no other name outside the tabs.
names-docs.html features all of them, each in its own look. docs/reference/PREFIX_NAMES.md is the same for the repository.
The facts are ar.io's (docs.ar.io/learn/arns and /learn/arns/ants, read 2026-12-28); slots are as last read from the chain."""
import html, json
E = lambda t: html.escape(t, quote=True)
SITE = 'https://agenticplace.pythai.net/marketspace/main/'
asked = lambda n, d: d.get('ask') or 'the owner of ' + n
used = lambda r: (sum(k != '@' for k in r['records']), r['undernameLimit'], r['readAt'][:10])

OWN = [('Point the name at a new page', 'Yes, once the record is in your wallet\'s name', 'Yes'),
       ('Pass the record to another wallet', 'Yes', 'Yes'),
       ('Use it as your wallet\'s primary name on ar.io', 'Yes; ar.io charges a fee', 'Can take it off'),
       ('Remove the record', 'ar.io does not list it among a holder\'s rights', 'Yes'),
       ('Change or erase a page already on Arweave', 'No', 'No')]

def facts(n, d, r):
    """What both the page and the Markdown say, as (id, heading, paragraphs, steps)."""
    u, lim, at = used(r); a = asked(n, d)
    return [
        ('start', 'How to get one', [], [f'Type the prefix you want. The page says at once whether it is free under {n}.',
            'Give it a page: publish your own files, or let the page make one from a few words. Files up to about 105 KB each are normally free to publish, within ar.io\'s allowance for each wallet and connection.',
            f'Connect a Solana wallet. The owner of {n} mints directly. Anyone else buys the name when it is on sale, or asks for it.']),
        ('price', 'What it costs', [d['about'][-1], 'The page shows the price before you pay. It is paid once: there is no renewal. When the desk is closed no price is shown, and asking is free.'], []),
        ('asking', f'Asking {a}', [f'A request is a small record on Arweave, signed by your wallet: the name, the page it should open and the wallet it is for. It is free and sends nothing on chain. It is also public and permanent.',
            f'It is a request, not a reservation. It does not hold the name, and nothing obliges {a} to mint it.'], []),
        ('slots', 'Slots', [f'{n} has room for {lim} prefixes. {u or "None"} {"was" if u == 1 else "were"} in use on {at}; the minting page reads the number live.',
            'A new prefix takes one slot. Changing its page takes none. Removing it gives the slot back.'], []),
        ('address', 'How the address is written', [f'With an underscore: yourname_{n}.ar.io. A dot, yourname.{n}.ar.io, does not open on public gateways. Any ar.io gateway that serves names opens it, and apps that use ar.io\'s Wayfinder open ar://yourname_{n}.',
            f'A prefix is 1 to {62 - len(n)} characters: a to z, 0 to 9 and hyphens, with no hyphen first or last.'], [])]
YOURS = lambda n: f'The page on Arweave cannot be changed or erased by anyone. The record that points the name at it can be changed, and ar.io gives that power to more than one hand: to the wallet named on the record, and to the owner of {n} and any controller that owner adds. A record that names no wallet stays with the owner of {n}. Keep the Arweave id of your page: it opens the page whatever happens to the name.'

def body(n, d, r):
    f = {x[0]: x for x in facts(n, d, r)}
    def sec(k):
        i, h, ps, steps = f[k]
        return f'<section id="{i}"><h2>{E(h)}</h2>' + ''.join(f'<p>{E(p)}</p>' for p in ps) + ('<ol>' + ''.join(f'<li>{E(s)}</li>' for s in steps) + '</ol>' if steps else '') + '</section>'
    table = ''.join(f'<tr><th scope="row">{E(a)}</th><td>{E(b)}</td><td>{E(c)}</td></tr>' for a, b, c in OWN)
    return f'''<div class="dg">
<div class="dg-top"><h1>{E(d['guide']['lead'])}</h1><p class="dg-addr"><b>yourname</b>_{n}.ar.io</p><p class="lead">{E(d['tagline'])}</p>
<div class="dg-go"><a class="push" href="{n}.html">{"Get a name" if "claim" not in d else E(d["claim"])}</a><a href="https://{n}.ar.io/" rel="noopener">Open {n}.ar.io</a></div></div>
<section id="for"><h2>What to put behind it</h2><p>{E(d['about'][0])}</p><dl class="dg-uses">{''.join(f'<div><dt>{E(a)}</dt><dd>{E(b)}</dd></div>' for a, b in d['guide']['uses'])}</dl>
<div class="dg-go"><span class="mute">Try</span>{''.join(f'<a href="{n}.html?label={i}">{i}_{n}</a>' for i in d['ideas'])}</div></section>
{sec('start')}
{sec('price')}
<section id="yours"><h2>What is yours</h2><p>{E(YOURS(n))}</p><table class="dg-t"><thead><tr><th scope="col">Who can</th><th scope="col">You, as holder of the prefix</th><th scope="col">The owner of {n}</th></tr></thead><tbody>{table}</tbody></table></section>
{sec('asking')}
{sec('slots')}
{sec('address')}
<p class="tool-links"><a href="https://docs.ar.io/learn/arns" rel="noopener">Names, in ar.io's own words</a> <a href="https://docs.ar.io/learn/arns/ants" rel="noopener">Who controls a name</a> <a href="https://console.ar.io/domains/{n}" rel="noopener">{n} on console.ar.io</a></p>
</div>'''

def shell(head_, attrs, nav, main):
    return f'''<!DOCTYPE html>
<!-- written by deploy/domain_docs.py from domains.json; edit those, not this page -->
<html lang="en" data-guide {attrs}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="../ap.css?v=d0396f73da">
<link rel="stylesheet" href="../ap-tool.css?v=983e556d00">
{head_}
<link rel="stylesheet" href="main.css">
<link rel="stylesheet" href="domains.css">
</head>
<body>
<script src="../ap-shell.js?v=a53c0e3b20" data-root="../" data-page="names"></script>
<div id="nd-bar" hidden>
  <nav class="nav nd-tabs" aria-label="Guides to the names">{nav}</nav>
</div>
<script src="names-bar.js"></script>
<main class="wrap">
{main}
</main>
</body>
</html>
'''

def head(title, desc, url, img, site, icons):
    ld = {'@context': 'https://schema.org', '@type': 'TechArticle', 'headline': title, 'description': desc, 'url': url, 'image': img, 'publisher': {'@type': 'Organization', 'name': 'AgenticPlace', 'url': 'https://agenticplace.pythai.net/marketspace/'}}
    return '\n'.join([f'<title>{E(title)}</title>', f'<meta name="description" content="{E(desc)}">', f'<link rel="canonical" href="{url}">', '<meta name="robots" content="index, follow, max-image-preview:large">', *icons,
        '<meta property="og:type" content="article">', f'<meta property="og:site_name" content="{E(site)}">', f'<meta property="og:title" content="{E(title)}">', f'<meta property="og:description" content="{E(desc)}">', f'<meta property="og:url" content="{url}">',
        f'<meta property="og:image" content="{img}">', '<meta property="og:image:width" content="1200">', '<meta property="og:image:height" content="630">', '<meta name="twitter:card" content="summary_large_image">',
        '<script type="application/ld+json">' + json.dumps(ld, separators=(',', ':')).replace('<', '\\u003c') + '</script>'])

def pages(cfg, icon):
    """{file: text} for the guides; icon(name) is the list of <link> tags of a name's mark."""
    order, D, R = cfg['order'], cfg['domains'], cfg['records']; out = {}
    tabs = lambda end: ''.join(f'<a href="{n}-docs.html" data-n="{n}">{n}</a>' for n in order) + end
    for n in order:
        d = D[n]; desc = f'What a yourname_{n}.ar.io name is for, how to get one, what it costs and what is yours.'
        out[n + '-docs.html'] = shell(head(f'{n} names on ar.io: the guide', desc, SITE + n + '-docs.html', SITE + f'gfx/og-{n}.png', n.upper() + ' on ar.io', icon(n)), f'data-page-name="{n}" data-name="{n}"', tabs(f'<a class="nd-end" href="{n}.html">Get a name</a>'), body(n, d, R[n]))
    features = ''
    for n in order:
        d = D[n]; u, lim, at = used(R[n])
        features += f'''<section class="dg-f" data-name="{n}" id="{n}"><div class="dg-head"><img src="gfx/icon-{n}.svg" alt=""><span class="dg-w">{n}</span></div>
<h2>{E(d['guide']['lead'])}</h2><p class="dg-addr"><b>yourname</b>_{n}.ar.io</p><p>{E(d['about'][0])}</p>
<dl class="dg-uses">{''.join(f'<div><dt>{E(a)}</dt><dd>{E(b)}</dd></div>' for a, b in d['guide']['uses'])}</dl>
<p class="mute">{E(d['about'][-1])} Room for {lim} prefixes; {u} in use on {at}.</p>
<div class="dg-go"><a class="push" href="{n}.html">Get {'an' if n[0] in 'aeiou' else 'a'} {n} name</a><a href="{n}-docs.html">Read its guide</a></div></section>
'''
    main = f'''<div class="dg"><div class="dg-top"><h1>{words(len(order))} names on ar.io, and what each is for</h1><p class="lead">Each is a permanent name with a character of its own. Your prefix goes in front, and the page behind it is kept on Arweave.</p></div>
{features}<section id="yours"><h2>The same for all of them</h2><p>A prefix opens on every ar.io gateway that serves names. It is paid once. The page behind it cannot be erased; the record that points at it can be changed by the wallet named on it, and by the owner of the main name. Each guide says who can do what.</p></section></div>'''
    out['names-docs.html'] = shell(head('Names on ar.io: ' + ', '.join(order), 'Permanent names on ar.io, each for something of its own: ' + ', '.join(order) + '. What each is for and how to get one.', SITE + 'names-docs.html', SITE + f'gfx/og-{order[0]}.png', 'Names on ar.io', icon('')), 'data-any', tabs('<a class="nd-end" href="permascalp.html">Import a site</a>'), main)
    return out

words = lambda k: {2: 'Two', 3: 'Three', 4: 'Four', 5: 'Five', 6: 'Six', 7: 'Seven'}.get(k, str(k))

def markdown(cfg):
    order, D, R = cfg['order'], cfg['domains'], cfg['records']
    m = ['<!-- written by deploy/domain_docs.py from deploy/main-pages/domains.json; run deploy/build_domains.py, do not edit this file -->', '# Prefix names on ar.io', '',
         f'{words(len(order))} permanent names on ar.io are open to prefixes: `yourname_bankon.ar.io` puts the prefix `yourname` in front of `bankon`. Each name has its own purpose, look, page and guide. This document features them one by one, then says what holds for all.', '',
         '| Name | For | Slots used | Minting page | Guide |', '| --- | --- | --- | --- | --- |']
    for n in order:
        u, lim, at = used(R[n]); m.append(f'| [{n}](#{n}) | {D[n]["for"]} | {u} of {lim} | [`{n}.html`](../../deploy/main-pages/{n}.html) | [`{n}-docs.html`](../../deploy/main-pages/{n}-docs.html) |')
    m += ['', f'Slots as read from the chain on {used(R[order[0]])[2]}. The minting pages read them live.', '']
    for n in order:
        d = D[n]; m += [f'## {n}', '', f'![{n}: {d["card"]}](../../deploy/main-pages/gfx/og-{n}.png)', '', f'**{d["guide"]["lead"]}.** `yourname_{n}.ar.io`', '', d['about'][0], '']
        m += [f'- **{a}.** {b}' for a, b in d['guide']['uses']] + ['', d['about'][-1], '', 'Prefixes to try: ' + ', '.join(f'`{i}_{n}`' for i in d['ideas']) + f'. A visitor who cannot mint asks {asked(n, d)}.', '']
    n = 'the main name'
    m += ['## What holds for every name', '', '### What is yours', '', YOURS(n), '', '| Who can | The holder of the prefix | The owner of the main name |', '| --- | --- | --- |'] + [f'| {a} | {b} | {c} |' for a, b, c in OWN]
    m += ['', '### Asking for a name', '', 'A request is a small JSON record on Arweave, signed by the visitor\'s Solana wallet, free and public. It holds nothing and obliges no one. It is found by its tags: `Type: overlord-submission` (the format\'s name, the same under every main name), `Base-Name`, `Undername`, `Target`, `Owner`.', '',
          '### Words', '', '- **Prefix**: what stands in front of the main name, joined with an underscore. ar.io\'s documents, SDK and API call it an *undername*; those identifiers (`setUndernameRecord`, `undernameLimit`, `/names/arns/undername`) stay as they are in code.', '- **Slot**: room for one prefix under a main name.', '- **Desk**: the service that sells a prefix for USDC on Base and mints it. When it is closed the pages show no price.', '',
          '### Where the words and looks live', '', '`deploy/main-pages/domains.json` holds each name\'s words, `domains.css` its colours and headings, `gfx/og-<name>.png` its card and `gfx/icon-<name>.svg` its mark. `python3 deploy/build_domains.py` writes the minting pages, the guides, the marks and this document; `--check` fails if any is out of date.', '',
          '### Sources', '', '- [ar.io: the name system](https://docs.ar.io/learn/arns)', '- [ar.io: name tokens, and who can do what](https://docs.ar.io/learn/arns/ants)', '- [ar.io: the upload limits](https://docs.ar.io/SKILL.md)', '']
    return '\n'.join(m)
