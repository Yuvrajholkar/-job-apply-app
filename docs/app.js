'use strict';
(() => {
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
const safeUrl = u => /^https:\/\//.test(u || '') ? u : '';
const ST = { toapply: 'To apply', applied: 'Applied', followup: 'Follow up', interview: 'Interview', offer: 'Offer', rejected: 'Rejected', skipped: 'Not for me' };
const pad = n => String(n).padStart(2, '0');
const today = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
const days = s => { if (!s) return 0; const [y, m, d] = s.split('-').map(Number); return Math.floor((new Date() - new Date(y, m - 1, d)) / 864e5); };
const nice = s => { if (!s) return ''; const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }); };
const copyIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/></svg>';

/* ---------- storage: everything personal lives only on this phone ---------- */
const KEY = 'apply.v1';
let S = { profile: {}, state: {}, mine: [], theme: 'system' };
try { S = { ...S, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch (e) {}
const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast('Could not save on this phone'); } };
let remote = [];
const jobs = () => {
  const all = [...remote, ...S.mine.map(j => ({ ...j, source: 'me' }))];
  return all.map(j => ({ ...j, ...(S.state[j.id] || {}) }));
};
const job = id => jobs().find(j => j.id === id);
const setJob = (id, patch) => { S.state[id] = { ...(S.state[id] || {}), ...patch }; persist(); };
const st = j => j.status || 'toapply';
const due = j => st(j) === 'followup' || (st(j) === 'applied' && days(j.appliedOn) >= 7);
const applyTheme = () => { if (S.theme === 'system') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = S.theme; };
applyTheme();

/* ---------- small helpers ---------- */
let tt;
const toast = m => { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 2200); };
const copy = async (txt, msg) => {
  try { await navigator.clipboard.writeText(txt); toast(msg || 'Copied'); }
  catch (e) {
    const a = document.createElement('textarea'); a.value = txt; a.setAttribute('readonly', ''); a.style.position = 'fixed'; a.style.opacity = '0';
    document.body.append(a); a.select();
    try { document.execCommand('copy'); toast(msg || 'Copied'); } catch (_) { toast('Copy failed, press and hold to select'); }
    a.remove();
  }
};

/* ---------- prompts for Claude ---------- */
const P = () => S.profile || {};
const rules = `Rules for everything you write:
- UK English, first person, as the candidate. Warm, direct, confident, never salesy.
- Use concrete, specific examples from the background below, with their real numbers. Never generic claims.
- Never invent experience, numbers, employers or skills that are not in the background.
- Banned: "passionate", "fast-paced", "leverage", "dynamic", "synergy", "I am excited to apply", "proven track record", em dashes. Use commas or full stops instead.
- Plain text only. No markdown, no headings, no bullet symbols.
- Seniority: present the candidate as a senior individual contributor, not a lead or head.`;
const bg = () => { const p = P(); return `CANDIDATE: ${p.name || ''}, ${p.headline || ''}
Location: ${p.location || ''}. Right to work: ${p.rtw || ''}. Portfolio: ${p.portfolio || ''}.
Notice period: ${p.notice || 'not given'}. Salary expectation: ${p.salary || 'not given'}.
BACKGROUND:
${p.background || ''}${p.style ? '\n\nWRITING STYLE NOTES:\n' + p.style : ''}`; };
const jobText = j => j ? `ROLE: ${j.title} at ${j.company}. Location: ${j.where || ''}. Salary: ${j.pay || 'not listed'}.
Job link: ${j.url || ''}
Why it fits: ${j.why || ''}${j.desc ? '\nJOB DESCRIPTION:\n' + j.desc : ''}` : '';
const portfolioShort = () => (P().portfolio || 'uvdesign.uk').replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
const letterPrompt = j => `${rules}

${bg()}

${jobText(j)}

Write a cover letter for this role, 300 to 350 words. If you can, read the job link first.
Structure: open with one concrete moment from this company's users or product that shows you understand their problem (no "I am writing to apply"). Then two or three short paragraphs, each tying one specific piece of the candidate's work, with its result, to something this role needs. Name the company and role naturally. Close with one line on working arrangements if the location needs it, then this exact paragraph: "My portfolio at ${portfolioShort()} shows this work in more detail. I have the right to work in the UK and don't need sponsorship, and I'd welcome the chance to talk."
Start with "Dear ${j.company} Hiring Team," and end with "Kind regards," then a blank line, then "${P().name || ''}". Output only the letter.`;
const answerPrompt = (q, j, len) => `${rules}

${bg()}

${jobText(j)}

Answer this question from a job application form for the role above:
"${q}"
Length: ${len === 'short' ? 'one or two sentences, under 50 words' : len === 'long' ? 'about 200 to 250 words' : 'about 90 to 130 words'}. If it asks for a fact (salary, notice period, right to work, location), answer the fact plainly from the candidate details. If it asks for an example, use one specific project with its result. Output only the answer.`;
const followPrompt = j => `${rules}

${bg()}

${jobText(j)}

I applied for this role on ${nice(j.appliedOn) || 'recently'} and have not heard back. Write a short, friendly follow-up message to the recruiter or hiring manager, under 90 words, that I can send by email or LinkedIn. Mention one specific, relevant piece of my work in a single sentence. Output only the message.`;

/* Hand-off: copy the prompt, open Claude, then paste the reply back here. No API key needed. */
const openClaude = prompt => {
  copy(prompt, 'Prompt copied. Opening Claude…');
  const url = 'https://claude.ai/new?q=' + encodeURIComponent(prompt);
  window.open(url.length < 14000 ? url : 'https://claude.ai/new', '_blank', 'noopener');
};

/* In-app drafting through /api/draft (key lives on the server; the phone sends its private app key). */
/* Switched off (11 Dec): Yuvraj chose to keep the copy-and-paste flow, no API key. Set AI_ON = true to bring it back. */
const AI_ON = false;
const aiReady = () => AI_ON && !!S.appKey;
let aiBusy = null;
const aiDraft = async (kind, prompt, jid, q) => {
  showHand(kind === 'letter' ? 'letter' : kind === 'follow' ? 'follow' : 'answer', jid, q);
  const box = $('#paste-' + (kind === 'letter' ? 'letter' : kind === 'follow' ? 'follow' : 'answer'));
  if (!box) return;
  aiBusy?.abort(); aiBusy = new AbortController();
  box.value = ''; box.placeholder = 'Claude is writing…'; box.readOnly = true;
  try {
    const r = await fetch('api/draft', { method: 'POST', signal: aiBusy.signal, headers: { 'content-type': 'application/json', 'x-app-key': S.appKey }, body: JSON.stringify({ kind, prompt }) });
    if (!r.ok) {
      box.readOnly = false; box.placeholder = "Paste Claude's reply";
      if (r.status === 503) { toast('Opening the Claude app instead'); return openClaude(prompt); }
      if (r.status === 401) { toast('This phone is not allowed to use in-app Claude. Load the latest setup link.'); return; }
      toast('Could not draft right now'); return;
    }
    const rd = r.body.getReader(); const dec = new TextDecoder();
    for (;;) { const { done, value } = await rd.read(); if (done) break; box.value += dec.decode(value, { stream: true }); box.style.height = 'auto'; box.style.height = box.scrollHeight + 'px'; }
    toast('Done. Check it, then tap Save.');
  } catch (e) { if (e.name !== 'AbortError') toast('Connection lost. Try again.'); }
  box.readOnly = false; box.placeholder = "Paste Claude's reply";
};

/* ---------- cover letter PDF ---------- */
let pdfLib = null;
const loadPdf = () => pdfLib || (pdfLib = new Promise((ok, no) => {
  const s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js';
  s.onload = () => ok(window.jspdf.jsPDF); s.onerror = () => { pdfLib = null; no(); }; document.head.append(s);
}));
const makePdf = async j => {
  const JsPDF = await loadPdf().catch(() => null); if (!JsPDF) return toast('PDF tool did not load. Check your connection.');
  const p = P(); const d = new JsPDF({ unit: 'mm', format: 'a4' }); const W = 170; let y = 24;
  d.setFont('helvetica', 'bold'); d.setFontSize(20); d.text(p.name || '', 20, y); y += 7;
  d.setFont('helvetica', 'normal'); d.setFontSize(10); d.setTextColor(90);
  d.text([p.headline, p.email, p.phone, p.portfolio].filter(Boolean).join('  ·  ').replace(/https:\/\/(www\.)?/g, ''), 20, y); y += 12;
  d.setTextColor(20); d.setFontSize(11);
  d.text(new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }), 20, y); y += 10;
  const clean = (j.letter || '').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/—/g, ', ');
  for (const para of clean.split(/\n/)) { const lines = para.trim() ? d.splitTextToSize(para, W) : ['']; for (const l of lines) { if (y > 280) { d.addPage(); y = 20; } d.text(l, 20, y); y += 5.4; } }
  const first = (p.name || 'Me').split(' ')[0]; const co = (j.company || 'Company').replace(/[^A-Za-z0-9]+/g, '');
  const name = `${first}_${co}_Cover_letter.pdf`;
  const blob = d.output('blob');
  const file = new File([blob], name, { type: 'application/pdf' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000); toast('PDF saved');
};

/* ---------- CVs: PDFs kept on this phone (IndexedDB) ---------- */
const CVS = [['design', 'Product design CV'], ['pm', 'Product manager CV']];
const idb = () => new Promise((ok, no) => { const r = indexedDB.open('apply-files', 1); r.onupgradeneeded = () => r.result.createObjectStore('files'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const fileOp = async (mode, fn) => { const db = await idb(); return new Promise((ok, no) => { const t = db.transaction('files', mode); const q = fn(t.objectStore('files')); t.oncomplete = () => ok(q && q.result); t.onerror = () => no(t.error); }); };
const getCv = k => fileOp('readonly', st => st.get(k));
const putCv = (k, v) => fileOp('readwrite', st => st.put(v, k));
const delCv = k => fileOp('readwrite', st => st.delete(k));
let cvMeta = {};
const loadCvMeta = async () => { try { for (const [k] of CVS) { const f = await getCv(k); cvMeta[k] = f ? { name: f.name, size: f.blob.size } : null; } } catch (e) {} };
const shareOrSave = async (blob, name) => {
  const file = new File([blob], name, { type: blob.type || 'application/pdf' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000); toast('Saved to Downloads');
};
const cvRows = () => `<div class="rows">${CVS.map(([k, l]) => cvMeta[k]
  ? `<div class="copyrow"><span><small>${esc(l)}</small>${esc(cvMeta[k].name)}</span><button class="link" data-cvget="${k}">Download</button></div>`
  : `<label class="copyrow" style="margin:0;font-size:16px;font-weight:400;cursor:pointer"><span><small>${esc(l)}</small><span style="color:var(--acc);font-weight:600">Add PDF</span></span><input type="file" accept="application/pdf,.pdf" data-cvput="${k}" hidden></label>`).join('')}</div>`;

/* ---------- views ---------- */
const view = $('#view');
const item = (j, right) => `<a class="item" href="#job/${encodeURIComponent(j.id)}"><div>
<div class="co">${j.source !== 'me' && days(j.added) < 2 && st(j) === 'toapply' ? '<span class="dot" aria-label="New"></span>' : ''}${esc(j.company)}</div>
<h2>${esc(j.title)}</h2>
<div class="meta">${esc((j.where || '').split(' · ')[0])}${j.pay ? ' · ' + esc(j.pay) : ''}</div>${st(j) === 'toapply' && j.letter ? `<div class="ready">Ready to send${j.mins ? ' · about ' + j.mins + ' min' : ''}</div>` : ''}</div>${right || '<span class="chev" aria-hidden="true">›</span>'}</a>`;

const needsSetup = () => !P().name;
const needsKey = () => !S.packPriv && remote.some(j => j.pack);
const keyBox = () => setupBox().replace('<h2 style="margin-bottom:6px">Load your details</h2>', '<h2 style="margin-bottom:6px">Unlock your ready letters</h2>').replace('In the chat, press and hold the setup link', 'Your cover letters and answers are written but locked. In the chat, press and hold the newest setup link');

const isPM = j => /product (manager|owner)|\b(pm|po)\b/i.test(j.title || '');
const isLI = j => j.ats === 'LinkedIn' || /linkedin\.com/.test(j.url || '');
const FILTERS = [
  ['all', 'All', () => true],
  ['design', 'Design', j => !isPM(j)],
  ['pm', 'PM / PO', isPM],
  ['linkedin', 'LinkedIn', isLI],
  ['company', 'Company sites', j => !isLI(j) && !/reed\.co\.uk|indeed|totaljobs/.test(j.url || '')],
];
const order = j => { const i = remote.findIndex(r => r.id === j.id); return i < 0 ? 1e6 + S.mine.findIndex(m => m.id === j.id) : i; };
const vApply = () => {
  const all = jobs().filter(j => st(j) === 'toapply').sort((a, b) => (b.added || '').localeCompare(a.added || '') || order(b) - order(a));
  const fs = FILTERS.filter(([k, , f]) => k === 'all' || all.some(f));
  if (!fs.some(([k]) => k === S.af)) S.af = 'all';
  const list = all.filter(FILTERS.find(([k]) => k === S.af)[2]);
  const dues = jobs().filter(due).length;
  return `<div class="head"><h1>${all.length ? all.length + ' role' + (all.length > 1 ? 's' : '') + ' to apply for' : 'All caught up'}</h1><p class="sub">${all.some(j => j.letter) ? 'Newest first. Letters and answers are written: open one, copy, send.' : 'Newest first. About 5 minutes each.'}</p></div>
${needsSetup() ? setupBox() : needsKey() ? keyBox() : ''}
${dues ? `<a class="notice" href="#tracker"><span>${dues} application${dues > 1 ? 's' : ''} ready for a follow-up</span><span class="chev">›</span></a>` : ''}
${all.length > 1 ? `<div class="chips" role="group" aria-label="Filter roles">${fs.map(([k, l, f]) => `<button data-af="${k}" aria-pressed="${S.af === k}">${l} <span>${all.filter(f).length}</span></button>`).join('')}</div>` : ''}
${list.length ? `<div class="list">${list.map(j => item(j)).join('')}</div>` : '<div class="empty">New roles appear here when they are found.</div>'}
<a class="link" href="#add" style="margin-top:12px">+ Add a role I found</a>`;
};

const quick = () => { const p = P(); return [['Email', p.email], ['Phone', p.phone], ['Portfolio', p.portfolio], ['LinkedIn', p.linkedin], ['Location', p.location], ['Right to work', p.rtw], ['Notice period', p.notice], ['Salary expectation', p.salary]].filter(x => x[1]); };
const details = () => quick().length ? `<div class="rows">${quick().map(([k, v], i) => `<button class="copyrow" data-copyq="${i}" aria-label="Copy ${esc(k)}"><span><small>${esc(k)}</small>${esc(String(v).replace(/^https:\/\/(www\.)?/, ''))}</span>${copyIcon}</button>`).join('')}</div>` : '<a class="link" href="#me">Add your details in Profile</a>';

const pasteBox = (kind, label, jid) => `<div class="card" id="hand-${kind}" ${S.pending && S.pending.jid === jid && S.pending.kind === kind ? '' : 'hidden'}>
${aiReady() ? '<p class="sub" style="margin:0 0 10px">Claude writes it here. Check it, edit anything you like, then save.</p>' : '<ol><li>Claude opens with your prompt. If it is empty, paste it: it is already copied.</li><li>Copy Claude\'s reply.</li><li>Paste it below and save.</li></ol>'}
<label for="paste-${kind}" style="margin-top:0">${label}</label>
<textarea id="paste-${kind}" placeholder="Paste Claude's reply"></textarea>
<button class="btn" style="margin-top:10px" data-savepaste="${kind}">Save</button><button class="link mute" data-cancelpaste style="width:100%;justify-content:center">Cancel</button></div>`;

let len = 'medium';
const vJob = id => {
  const j = job(id);
  if (!j) return `<a class="back" href="#apply">‹ Back</a><div class="empty">${remote.length ? 'That role is no longer in your list.' : 'Loading…'}</div>`;
  const url = safeUrl(j.url), todo = st(j) === 'toapply', nq = (j.answers || []).length;
  return `<a class="back" href="#${todo ? 'apply' : 'tracker'}">‹ Back</a>
<p class="co" style="margin:0 0 2px">${esc(j.company)}</p>
<h1>${esc(j.title)}</h1>
<p class="facts">${esc(j.where)}${j.pay ? ' · ' + esc(j.pay) : ''}</p>
${todo ? '' : `<p class="facts"><span class="pill${due(j) ? ' due' : ''}">${esc(due(j) && st(j) === 'applied' ? 'Follow up due' : ST[st(j)])}</span>${j.appliedOn ? ' &nbsp;Applied ' + esc(nice(j.appliedOn)) : ''}</p>`}
${j.why ? `<p class="why">${esc(j.why)}</p>` : ''}

<section class="step"><div class="sh"><span class="n${j.letter ? ' ok' : ''}">${j.letter ? '✓' : '1'}</span><h2>Cover letter</h2></div>
${j.letter ? `<div class="letter" id="letter">${esc(j.letter)}</div>
<button class="link" id="more">Read full letter</button>
<div class="two" style="margin-top:8px"><button class="btn" data-copyl>Copy</button><button class="btn sec" data-pdf>Save PDF</button></div>
<div class="tools"><button class="link" data-edit>Edit</button><button class="link" data-write>${aiReady() ? 'Rewrite' : 'Rewrite with Claude'}</button></div>`
    : j.pack && needsKey() ? keyBox() : `<p class="sub" style="margin:0 0 14px">Claude writes one from your real projects${aiReady() ? ' in about 20 seconds' : '. Copy it back here and it is saved'}.</p><button class="btn" data-write>${aiReady() ? 'Write my cover letter' : 'Write with Claude'}</button>`}
${pasteBox('letter', 'Your cover letter', id)}</section>

<section class="step"><div class="sh"><span class="n${nq ? ' ok' : ''}">${nq ? '✓' : '2'}</span><h2>Form questions</h2></div>
${j.form ? `<p class="sub" style="margin:-6px 0 12px">${esc(j.form)}</p>` : ''}
<div id="qas">${(j.answers || []).map((x, i) => `<div class="qa"><div class="q">${esc(x.q)}</div><div class="a">${esc(x.a)}</div><div class="tools"><button class="link" data-copya="${i}">Copy answer</button><button class="link mute" data-dela="${i}">Remove</button></div></div>`).join('')}</div>
<div style="margin-top:${nq ? 14 : 0}px">
<textarea id="question" aria-label="Question from the form" placeholder="Paste a question from the form"></textarea>
<div class="seg" role="group" aria-label="Answer length">${['short', 'medium', 'long'].map(l => `<button data-len="${l}" aria-pressed="${l === len}">${l[0].toUpperCase() + l.slice(1)}</button>`).join('')}</div>
<button class="btn sec" data-ask>${aiReady() ? 'Draft answer' : 'Draft with Claude'}</button>
${S.pending && S.pending.jid === id && S.pending.kind === 'answer' ? `<p class="note">Question: ${esc(S.pending.q)}</p>` : ''}${pasteBox('answer', 'Claude\'s answer', id)}</div>
${(S.library || []).length ? `<details><summary>Common questions · ${S.library.length}</summary>${libList()}</details>` : ''}</section>

<section class="step"><div class="sh"><span class="n">3</span><h2>Your details</h2></div>
<p class="sub" style="margin:-6px 0 12px">Tap to copy into the form.</p>${details()}
<p class="sub" style="margin:16px 0 8px">Your CVs</p>${cvRows()}</section>

${todo ? '' : `<section class="step"><div class="sh"><h2>Follow-up</h2></div>
<p class="sub" style="margin:-6px 0 12px">A short, friendly note a week after applying is normal in the UK.</p>
<button class="btn sec" data-follow>${aiReady() ? 'Draft follow-up' : 'Draft follow-up with Claude'}</button>
${pasteBox('follow', 'Follow-up message', id)}
${j.followup ? `<div class="qa"><div class="a" style="color:var(--ink)">${esc(j.followup)}</div><div class="tools"><button class="link" data-copyf>Copy message</button></div></div>` : ''}</section>`}

<details><summary>Status and notes</summary>
<label for="stsel">Status</label><select id="stsel">${Object.entries(ST).map(([k, v]) => `<option value="${k}" ${st(j) === k ? 'selected' : ''}>${v}</option>`).join('')}</select>
<label for="notes">Notes</label><textarea id="notes" placeholder="Recruiter name, interview date, anything to remember">${esc(j.notes || '')}</textarea>
${j.source === 'me' ? '<button class="link mute" data-delrole style="margin-top:8px">Delete this role</button>' : ''}
</details>

<div class="dock"><div class="two"><button class="btn sec" ${todo ? 'data-applied' : st(j) === 'applied' ? 'data-unapply aria-pressed="true"' : 'disabled'}>${todo ? 'Mark applied' : st(j) === 'applied' ? 'Applied ✓ · Undo' : esc(ST[st(j)])}</button>${url ? `<a class="btn" href="${esc(url)}" target="_blank" rel="noopener" data-openjob>Open job ↗</a>` : '<span></span>'}</div></div>`;
};

let tf = 'active';
const vTracker = () => {
  const all = jobs().filter(j => st(j) !== 'toapply');
  const groups = { active: j => ['applied', 'followup', 'interview', 'offer'].includes(st(j)), due, closed: j => ['rejected', 'skipped'].includes(st(j)) };
  const names = { active: 'In progress', due: 'Follow up', closed: 'Closed' };
  const list = all.filter(groups[tf]).sort((a, b) => (b.appliedOn || '').localeCompare(a.appliedOn || ''));
  const sent = all.filter(j => j.appliedOn).length;
  return `<div class="head"><h1>Tracker</h1><p class="sub">${sent} application${sent === 1 ? '' : 's'} sent</p></div>
<div class="seg" role="group" aria-label="Filter">${Object.keys(groups).map(k => `<button data-tf="${k}" aria-pressed="${tf === k}">${names[k]} · ${all.filter(groups[k]).length}</button>`).join('')}</div>
${list.length ? `<div class="list" style="margin-top:12px">${list.map(j => item(j, `<span class="pill${due(j) ? ' due' : ''}">${esc(due(j) && st(j) === 'applied' ? 'Follow up' : ST[st(j)])}</span>`)).join('')}</div>` : '<div class="empty">Nothing here yet.</div>'}`;
};

const PF = [['name', 'Full name'], ['headline', 'Headline'], ['email', 'Email', 'email'], ['phone', 'Phone', 'tel'], ['portfolio', 'Portfolio link', 'url'], ['linkedin', 'LinkedIn link', 'url'], ['location', 'Location'], ['rtw', 'Right to work'], ['notice', 'Notice period'], ['salary', 'Salary expectation']];
const vMe = () => {
  const p = P(); const miss = ['notice', 'salary'].filter(k => !p[k]);
  return `<div class="head"><h1>Profile</h1><p class="sub">Stays on this phone. Used for one-tap copying and the prompts Claude gets.</p></div>
${needsSetup() ? setupBox() : ''}${p.name && miss.length ? `<div class="notice warn">Add your ${miss.map(k => k === 'notice' ? 'notice period' : 'salary expectation').join(' and ')}: most forms ask.</div>` : ''}
<form id="pf">${PF.map(([k, l, t]) => `<label for="p-${k}">${l}</label><input id="p-${k}" name="${k}" ${t ? `type="${t}"` : ''} value="${esc(p[k] || '')}" autocomplete="off">`).join('')}
<details><summary>Background Claude uses</summary>
<label for="p-background">Your CV and projects</label><textarea id="p-background" name="background" style="min-height:300px">${esc(p.background || '')}</textarea>
<label for="p-style">Writing style</label><textarea id="p-style" name="style">${esc(p.style || '')}</textarea></details>
<button class="btn" style="margin-top:20px">Save</button></form>

${(S.library || []).length ? `<div class="section"><h2>Common answers</h2><p class="sub" style="margin:0 0 4px">Ready for questions most forms ask. Tap to copy.</p><details><summary>Show all ${S.library.length}</summary>${libList()}</details></div>` : ''}

<div class="section"><h2>Your CVs</h2>
<p class="sub" style="margin:0 0 12px">Saved on this phone. Download one to attach it to an application.</p>${cvRows()}
${Object.values(cvMeta).some(Boolean) ? '<button class="link mute" data-cvclear>Replace CVs</button>' : ''}</div>

${needsSetup() ? '' : `<div class="section"><details><summary>Load details from a setup link</summary>${setupBox()}</details></div>`}

<div class="section"><h2>Appearance</h2>
<div class="seg" role="group" aria-label="Appearance">${[['system', 'Auto'], ['light', 'Light'], ['dark', 'Dark']].map(([k, l]) => `<button data-theme="${k}" aria-pressed="${S.theme === k}">${l}</button>`).join('')}</div></div>

<div class="section"><h2>Backup</h2>
<p class="sub" style="margin:0 0 12px">Your progress is saved on this phone only. Keep a copy in Files in case you clear your browser.</p>
<div class="two"><button class="btn sec" data-backup>Save backup</button><label class="btn sec" style="margin:0;font-size:16px">Restore<input type="file" id="restore" accept="application/json,.json" hidden></label></div></div>

<div class="section"><h2>Add to Home Screen</h2>
<p class="sub" style="margin:0">iPhone: tap Share, then Add to Home Screen. Android: tap the ⋮ menu, then Add to Home screen or Install app.</p></div>`;
};

const vAdd = () => `<a class="back" href="#apply">‹ Back</a><div class="head"><h1>Add a role</h1><p class="sub">Paste the link and the advert. It gets its own apply pack.</p></div>
<form id="addf">
<label for="a-url" style="margin-top:0">Job link</label><input id="a-url" name="url" type="url" inputmode="url" placeholder="https://">
<label for="a-title">Job title</label><input id="a-title" name="title" required>
<label for="a-company">Company</label><input id="a-company" name="company" required>
<label for="a-where">Location</label><input id="a-where" name="where" placeholder="Leeds · hybrid">
<label for="a-pay">Salary</label><input id="a-pay" name="pay">
<label for="a-desc">Job description</label><textarea id="a-desc" name="desc" placeholder="Paste the advert. Claude uses it for your letter."></textarea>
<button class="btn" style="margin-top:20px">Add role</button></form>`;

/* ---------- render ---------- */
let cur = '';
const route = () => (location.hash || '#apply').slice(1);
const render = () => {
  const h = route(); const same = h === cur; const y = scrollY; cur = h;
  const isJob = h.startsWith('job/');
  document.body.classList.toggle('pack', isJob);
  view.innerHTML = isJob ? vJob(decodeURIComponent(h.slice(4))) : h === 'tracker' ? vTracker() : h === 'me' ? vMe() : h === 'add' ? vAdd() : vApply();
  const tab = isJob || h === 'add' ? null : ['tracker', 'me'].includes(h) ? h : 'apply';
  for (const n of ['apply', 'tracker', 'me']) $('#n-' + n).setAttribute('aria-current', tab === n ? 'page' : 'false');
  const t = jobs().filter(j => st(j) === 'toapply').length, d = jobs().filter(due).length;
  $('#c-apply').innerHTML = t ? `<b>${t}</b>` : ''; $('#c-due').innerHTML = d ? `<b>${d}</b>` : '';
  scrollTo(0, same ? y : 0);
};
addEventListener('hashchange', () => { if (location.hash.startsWith('#setup=')) importSetup().then(render); else render(); });

/* ---------- interactions ---------- */
const jidNow = () => { const m = route().match(/^job\/(.+)/); return m ? decodeURIComponent(m[1]) : null; };
const showHand = (kind, jid, q) => { S.pending = { kind, jid, q: q || '' }; persist(); const c = $('#hand-' + kind); if (c) { c.hidden = false; setTimeout(() => c.scrollIntoView({ behavior: 'smooth', block: 'center' }), 300); } };

/* Open the job in a separate browser tab/app, so the user can switch back here to copy details.
   On the iPhone home-screen app a plain new-tab link opens a sheet that covers the app, so send it to Safari itself. */
const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const openJob = url => {
  if (isIOS && standalone()) {
    let left = false; const away = () => { left = true; };
    document.addEventListener('visibilitychange', away, { once: true }); addEventListener('blur', away, { once: true });
    location.href = 'x-safari-' + url;
    // Older iPhones without x-safari- links: fall back to the normal new-tab sheet.
    setTimeout(() => { if (!left) window.open(url, '_blank', 'noopener'); }, 1200);
    toast('Opened in Safari. Switch back here to copy');
  } else { window.open(url, '_blank', 'noopener'); toast('Opened in a new tab'); }
};
view.addEventListener('click', e => {
  const a = e.target.closest('a[data-openjob]'); if (!a) return;
  e.preventDefault(); openJob(a.href);
});
view.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset; const jid = jidNow(); const j = jid && job(jid);
  if ('copyq' in d) copy(quick()[+d.copyq][1]);
  else if ('copyl' in d) copy(j.letter, 'Letter copied');
  else if ('copya' in d) copy(j.answers[+d.copya].a, 'Answer copied');
  else if ('copyf' in d) copy(j.followup, 'Message copied');
  else if (d.copylib) copy(S.library[+d.copylib].a, 'Answer copied');
  else if ('dela' in d) { const a = [...j.answers]; a.splice(+d.dela, 1); setJob(jid, { answers: a }); render(); }
  else if ('pdf' in d) makePdf(j);
  else if ('write' in d) { if (needsSetup()) return toast('Add your details in Profile first'); if (aiReady()) aiDraft('letter', letterPrompt(j), jid); else { openClaude(letterPrompt(j)); showHand('letter', jid); } }
  else if ('follow' in d) { if (aiReady()) aiDraft('follow', followPrompt(j), jid); else { openClaude(followPrompt(j)); showHand('follow', jid); } }
  else if ('ask' in d) {
    const q = $('#question').value.trim(); if (!q) return toast('Paste a question first');
    if (needsSetup()) return toast('Add your details in Profile first');
    if (aiReady()) aiDraft('answer', answerPrompt(q, j, len), jid, q); else { openClaude(answerPrompt(q, j, len)); showHand('answer', jid, q); }
  }
  else if (d.savepaste) {
    const v = $('#paste-' + d.savepaste).value.trim(); if (!v) return toast('Paste Claude\'s reply first');
    if (d.savepaste === 'letter') setJob(jid, { letter: v });
    if (d.savepaste === 'follow') setJob(jid, { followup: v });
    if (d.savepaste === 'answer') { const q = (S.pending && S.pending.q) || $('#question').value.trim() || 'Question'; setJob(jid, { answers: [...(j.answers || []), { q, a: v }] }); }
    S.pending = null; persist(); render(); toast('Saved');
  }
  else if (d.cvget) { getCv(d.cvget).then(f => f ? shareOrSave(f.blob, f.name) : toast('CV not found')); }
  else if ('cvclear' in d) { Promise.all(CVS.map(([k]) => delCv(k))).then(loadCvMeta).then(render); }
  else if ('pastesetup' in d) {
    (navigator.clipboard && navigator.clipboard.readText ? navigator.clipboard.readText() : Promise.reject()).then(t => { const c = codeFrom(t); if (!c) return toast('No setup link copied. Copy it from the chat first.'); applySetup(c).then(ok => ok && render()); })
      .catch(() => { toast('Paste it by hand below'); const dt = b.parentElement.querySelector('details'); if (dt) dt.open = true; });
  }
  else if ('usesetup' in d) { const c = codeFrom(b.parentElement.querySelector('textarea').value); if (!c) return toast('That is not a setup link'); applySetup(c).then(ok => ok && render()); }
  else if ('cancelpaste' in d) { aiBusy?.abort(); S.pending = null; persist(); render(); }
  else if ('edit' in d) {
    $('#letter').outerHTML = `<textarea id="letterEd" style="min-height:420px">${esc(j.letter)}</textarea>`;
    $('#more')?.remove(); delete b.dataset.edit; b.textContent = 'Save edit'; b.dataset.saveedit = '1';
  }
  else if (d.saveedit) { setJob(jid, { letter: $('#letterEd').value }); render(); toast('Letter saved'); }
  else if (b.id === 'more') { const l = $('#letter'); l.classList.toggle('open'); b.textContent = l.classList.contains('open') ? 'Show less' : 'Read full letter'; }
  else if (d.len) { len = d.len; b.parentElement.querySelectorAll('button').forEach(c => c.setAttribute('aria-pressed', c === b)); }
  else if ('applied' in d) { setJob(jid, { status: 'applied', appliedOn: today() }); render(); toast('Marked applied. Follow-up reminder in 7 days.'); }
  else if ('unapply' in d) { setJob(jid, { status: 'toapply', appliedOn: '' }); render(); toast('Moved back to your apply list'); }
  else if (d.tf) { tf = d.tf; render(); }
  else if (d.af) { S.af = d.af; persist(); render(); }
  else if (d.theme) { S.theme = d.theme; persist(); applyTheme(); render(); }
  else if ('backup' in d) {
    const blob = new Blob([JSON.stringify(S, null, 1)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `apply-backup-${today()}.json`; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000); toast('Backup saved');
  }
  else if ('delrole' in d) { S.mine = S.mine.filter(x => x.id !== jid); delete S.state[jid]; persist(); location.hash = '#apply'; toast('Role deleted'); }
});
view.addEventListener('change', async e => {
  const s = e.target; const jid = jidNow();
  if (s.id === 'stsel') { const p = { status: s.value }; const j = job(jid); if (['applied', 'followup', 'interview', 'offer'].includes(s.value) && !j.appliedOn) p.appliedOn = today(); setJob(jid, p); s.blur(); render(); toast('Status saved'); }
  if (s.dataset && s.dataset.cvput && s.files[0]) {
    const f = s.files[0]; if (f.size > 15e6) return toast('That file is too big');
    try { await putCv(s.dataset.cvput, { name: f.name, blob: f }); await loadCvMeta(); render(); toast('CV saved on this phone'); } catch (_) { toast('Could not save the CV'); }
  }
  if (s.id === 'notes') { setJob(jid, { notes: s.value }); toast('Note saved'); }
  if (s.id === 'restore' && s.files[0]) {
    try { const o = JSON.parse(await s.files[0].text()); if (!o || typeof o !== 'object' || !o.state) throw 0; S = { ...S, ...o }; persist(); applyTheme(); render(); toast('Restored'); }
    catch (_) { toast('That file is not a backup from this app'); }
  }
});
view.addEventListener('submit', e => {
  e.preventDefault(); const f = new FormData(e.target);
  if (e.target.id === 'pf') { const p = { ...P() }; for (const [k, v] of f) p[k] = String(v).trim(); S.profile = p; persist(); toast('Saved'); render(); }
  if (e.target.id === 'addf') {
    const o = Object.fromEntries([...f].map(([k, v]) => [k, String(v).trim()]));
    const id = 'me-' + (o.company + '-' + o.title).toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 50).replace(/^-|-$/g, '') + '-' + Date.now().toString(36);
    S.mine.push({ id, ...o, url: safeUrl(o.url), added: today() }); persist(); location.hash = '#job/' + encodeURIComponent(id);
  }
});

/* ---------- private apply packs: encrypted in the repo, key only on this phone ---------- */
const unb64 = t => Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
let ckey = null;
const openPack = async path => {
  if (!S.packPriv || !crypto.subtle) return null;
  ckey = ckey || await crypto.subtle.importKey('jwk', { ...S.packPriv, key_ops: ['deriveBits'] }, { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
  const r = await fetch(path, { cache: 'no-cache' }); if (!r.ok) return null;
  const o = await r.json(); if (o.v !== 2) return null;
  const epk = await crypto.subtle.importKey('raw', unb64(o.epk), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const bits = await crypto.subtle.deriveBits({ name: 'ECDH', public: epk }, ckey, 256);
  const aes = await crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', bits), 'AES-GCM', false, ['decrypt']);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(o.iv) }, aes, unb64(o.ct));
  return JSON.parse(new TextDecoder().decode(pt));
};
const loadPacks = async () => {
  if (!S.packPriv) return false; let changed = false;
  try { const l = await openPack('packs/library.json'); if (l && Array.isArray(l.library)) { S.library = l.library; changed = true; } } catch (e) {}
  for (const j of remote) {
    if (!j.pack || (S.state[j.id] || {}).packed === j.pack) continue;
    try {
      const p = await openPack('packs/' + encodeURIComponent(j.id) + '.json'); if (!p) continue;
      const cur = S.state[j.id] || {}; const have = new Set((cur.answers || []).map(x => x.q));
      const patch = { packed: j.pack, answers: [...(p.answers || []).filter(x => !have.has(x.q)), ...(cur.answers || [])] };
      if (p.letter && !cur.letter) patch.letter = p.letter;
      S.state[j.id] = { ...cur, ...patch }; changed = true;
    } catch (e) {}
  }
  if (changed) persist(); return changed;
};
const libList = () => (S.library || []).map((x, i) => `<div class="qa"><div class="q">${esc(x.q)}</div><div class="a">${esc(x.a)}</div><div class="tools"><button class="link" data-copylib="${i}">Copy answer</button></div></div>`).join('');

/* ---------- one-time setup link: #setup=<deflate-raw, base64url JSON> ---------- */
const importSetup = async () => {
  const m = location.hash.match(/^#setup=([A-Za-z0-9_-]+)/); if (!m) return;
  history.replaceState(null, '', location.pathname + '#apply');
  await applySetup(m[1]);
};
const applySetup = async code => {
  try {
    const bin = Uint8Array.from(atob(code.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
    const txt = await new Response(new Blob([bin]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
    const o = JSON.parse(txt);
    if (o.profile) S.profile = { ...(S.profile || {}), ...o.profile };
    if (o.appKey) S.appKey = o.appKey;
    if (o.packPriv && JSON.stringify(o.packPriv) !== JSON.stringify(S.packPriv)) { S.packPriv = o.packPriv; ckey = null; for (const k in S.state) delete S.state[k].packed; }
    for (const [id, letter] of Object.entries(o.letters || {})) if (!S.state[id]?.letter) setJob(id, { letter });
    persist(); toast('Your details are set up on this phone'); loadPacks().then(c => c && render()); return true;
  } catch (e) { toast('That setup link did not work'); return false; }
};
const codeFrom = t => { const m = String(t || '').match(/setup=([A-Za-z0-9_-]{50,})/) || String(t || '').trim().match(/^([A-Za-z0-9_-]{200,})$/); return m ? m[1] : ''; };
const setupBox = () => `<div class="card" style="margin:0 0 16px"><h2 style="margin-bottom:6px">Load your details</h2>
<p class="sub" style="margin:0 0 12px">In the chat, press and hold the setup link and tap Copy. Then tap the button below.</p>
<button class="btn" data-pastesetup>Paste setup link</button>
<details><summary>Paste it by hand instead</summary><textarea placeholder="Paste the setup link here"></textarea><button class="btn sec" style="margin-top:8px" data-usesetup>Load details</button></details></div>`;

/* ---------- boot ---------- */
(async () => {
  await importSetup();
  await loadCvMeta();
  render();
  try { const r = await fetch('jobs.json', { cache: 'no-cache' }); const d = await r.json(); remote = Array.isArray(d.jobs) ? d.jobs : []; }
  catch (e) { toast('Offline: showing saved roles'); }
  if (remote.length) { try { localStorage.setItem('apply.jobs', JSON.stringify(remote)); } catch (e) {} }
  else { try { remote = JSON.parse(localStorage.getItem('apply.jobs') || '[]'); } catch (e) {} }
  await loadPacks();
  const a = document.activeElement; if (!(a && view.contains(a) && /INPUT|TEXTAREA|SELECT/.test(a.tagName))) render();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
})();
