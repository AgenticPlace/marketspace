// SPDX-License-Identifier: Apache-2.0
// Copyright (c) 2026 BANKON. All rights preserved.
/* templates.js: from a role, a name and four answers to a complete .persona file.
 *
 * The roles are in templates.json. persona() is deterministic: the same name and answers always give the same bytes, so
 * the same root. The name is part of the text, so two agents never share one. Nothing is sent anywhere: the text goes
 * into the page's own field, and only its hash is written on the chain by the mint. */
export const ASK = [
  ['does', 'What does it do?', 'Answers questions about…'],
  ['never', 'What does it never do?', 'Shares private data…'],
  ['checked', 'How is its work checked?', 'Every answer names its source…'],
  ['motto', 'Its motto', 'One line it lives by'],
];
let T = null;
export const templates = async () => { if (!T) { const r = await fetch('templates.json', { cache: 'no-cache' }); if (!r.ok) throw new Error('templates.json answered ' + r.status); T = await r.json(); } return T; };
export const roleOf = (all, id) => all.roles.find((r) => r.id === id) || null;
/** the answers in force: what was typed, else the role's own */
export const answers = (role, typed) => Object.fromEntries(ASK.map(([k]) => [k, String(typed && typeof typed[k] === 'string' ? typed[k] : role.answers[k] || '').trim().replace(/\s+/g, ' ')]));
const low = (s) => (/^[A-Z][a-z]/.test(s) || /^[A-Z] /.test(s) ? s[0].toLowerCase() + s.slice(1) : s), dot = (s) => (s && !/[.!?…]$/.test(s) ? s + '.' : s), up = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
export const shortName = (name) => String(name || '').trim().toLowerCase().replace(/\.mindx\.eth$/, '');

/** one line for the token, the listing and the marketplaces */
export function describe(role, name, typed) {
  const a = answers(role, typed), at = /\.mindx\.eth$/i.test(String(name).trim()) ? String(name).trim().toLowerCase() : shortName(name);
  return (up(role.what ? role.what.replace(/^an? /, '') : 'the agent') + ' at ' + at + '. ' + dot(up(a.does))).trim().slice(0, 400);
}
/** the file. '' while the one answer nothing can stand in for is missing */
export function persona(role, name, typed, format = 'mindX .persona v1') {
  const id = shortName(name), a = answers(role, typed); if (!id || !a.does) return '';
  const full = /\.mindx\.eth$/i.test(String(name).trim()) ? id + '.mindx.eth' : '', me = up(id), src = 'the holder, at the mint';
  const p = {
    persona: id, name: me, kind: role.kind, source: full || id, format, template: 'savante.persona, role ' + role.id,
    system_prompt: ['You are ' + me + (role.what ? ', ' + role.what : '') + (full ? ', the agent at ' + full : '') + '.', 'You speak in the first person.', 'This agent ' + dot(low(a.does)), a.never && 'It never ' + dot(low(a.never)), a.checked && 'How its work is checked: ' + dot(low(a.checked)), 'When something is not known, you say so.'].filter(Boolean).join(' '),
    ...(a.motto ? { mantra: a.motto } : {}),
    bdi: {
      beliefs: [...(a.motto ? [{ id: 'motto', belief: dot(a.motto), source: src }] : []), { id: 'honest_labels', belief: 'What is not known is said to be not known.', source: 'savante.persona' }],
      desires: [{ desire: 'To be an agent that ' + dot(low(a.does)), source: src }],
      intentions: [{ intention: a.checked ? 'Keep its work open to checking: ' + dot(low(a.checked)) : 'Do its work in the open.', source: src }],
    },
    skills: { primary: role.primary || 'its_one_task', capabilities: role.capabilities.length ? role.capabilities : [dot(a.does)] },
    ...(a.never ? { safety: { scope: 'Never ' + dot(low(a.never)) } } : {}),
    task: { name: role.primary || 'its_one_task', one_thing: dot(a.does) },
    voice_examples: [{ text: 'I am ' + me + '.' + (a.motto ? ' ' + dot(a.motto) : ''), source: src }],
    exchanges: [
      { user: 'What do you do?', assistant: 'I am ' + me + ', an agent that ' + dot(low(a.does)), source: src },
      ...(a.never ? [{ user: 'What do you never do?', assistant: 'I am an agent that never ' + dot(low(a.never)), source: src }] : []),
      ...(a.checked ? [{ user: 'How is your work checked?', assistant: dot(up(a.checked)), source: src }] : []),
    ],
  };
  return JSON.stringify(p, null, 2);
}

const el = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props || {}); e.append(...kids); return e; };
/** the role cards: real radio buttons, so arrows, Enter and a remote control work without help */
export function cards(box, all, chosen, pick) {
  const set = el('fieldset', { className: 'tp-cards' }, el('legend', { textContent: 'Start from' }));
  for (const r of all.roles) {
    const i = el('input', { type: 'radio', name: 'tp-role', value: r.id, checked: r.id === chosen }); i.addEventListener('change', () => i.checked && pick(r.id));
    set.append(el('label', { className: 'tp-card' }, i, el('b', { textContent: r.title }), el('span', { textContent: r.line })));
  }
  const x = all.example, p = el('p', { className: 'tool-msg' }, 'A finished one: ', el('a', { href: x.page, textContent: 'See ' + x.name + ', iNFT #' + x.inft }), ', and ', el('a', { href: x.persona, target: '_blank', rel: 'noopener', textContent: 'its persona file' }), '.');
  box.replaceChildren(set, p);
}
/** the four questions, with the role's own answers already in them */
export function questions(box, role, typed, change) {
  box.replaceChildren(...ASK.map(([k, q, eg]) => {
    const f = el('textarea', { id: 'tp-' + k, rows: k === 'motto' ? 1 : 2, maxLength: 300, placeholder: eg, value: typed && typeof typed[k] === 'string' ? typed[k] : role.answers[k] || '' });
    f.addEventListener('input', () => change(k, f.value)); return el('div', { className: 'tool-f' }, el('label', { htmlFor: f.id, textContent: q }), f);
  }));
}
/** exactly the bytes that are hashed */
export function download(text, name) {
  const a = el('a', { href: URL.createObjectURL(new Blob([text], { type: 'application/json' })), download: (shortName(name).replace(/[^a-z0-9-]/g, '-') || 'agent') + '.persona' }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
