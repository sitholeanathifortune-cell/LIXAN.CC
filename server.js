#!/usr/bin/env node
'use strict';

/*
 * LIXAN.CC — an AI company you can open and watch.
 * Small Node.js server, no dependencies. Data lives in data/state.json.
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');
const DATA_DIR = path.join(ROOT, 'data');
const DATA_FILE = path.join(DATA_DIR, 'state.json');

/* ------------------------------------------------------------------ env */

function loadEnv() {
  const file = path.join(ROOT, '.env');
  if (!fs.existsSync(file)) return;
  for (const raw of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#') || line.startsWith('[')) continue;
    const eq = line.indexOf('=');
    if (eq < 1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = val;
  }
}
loadEnv();

const envPort = Number(process.env.PORT);
const PORT = Number.isInteger(envPort) && envPort > 0 && envPort < 65536 ? envPort : 3311;
const HOST = (process.env.HOST || '').trim() || '127.0.0.1';
const STEP_MS = Math.max(1000, Number(process.env.LIXAN_STEP_MS || 5000));
const DUR = { planned: STEP_MS, doing: Math.round(STEP_MS * 2.2), review: STEP_MS };
const TICK_MS = 1000;
const AI_TIMEOUT_MS = 45000;

/* ----------------------------------------------------------- definitions */

const DEPARTMENTS = [
  { id: 'management', name: 'Management / CEO', short: 'Management', icon: '♛', tagline: 'Sets the plan and keeps every team on track.' },
  { id: 'office', name: 'Office / PA', short: 'Office', icon: '✉', tagline: 'Charlotte checks every team and reports back to SAV.' },
  { id: 'sales', name: 'Sales', icon: '◎', tagline: 'Finds leads, follows up and closes deals.' },
  { id: 'marketing', name: 'Marketing and Ads', short: 'Marketing', icon: '▲', tagline: 'Runs campaigns, ads and growth ideas.' },
  { id: 'design', name: 'Design', icon: '✦', tagline: 'Makes logos, posters and brand visuals.' },
  { id: 'development', name: 'Development / Web', short: 'Development', icon: '⌘', tagline: 'Builds websites, pages and small tools.' },
  { id: 'content', name: 'Content and Video', short: 'Content', icon: '▶', tagline: 'Writes scripts, posts and video plans.' },
  { id: 'music', name: 'Music', icon: '♪', tagline: 'Supports SAV as a producer and DJ (BandLab: SAVAGEAGENT45).' },
  { id: 'support', name: 'Support / Customer Care', short: 'Support', icon: '☎', tagline: 'Answers customers and solves problems.' },
  { id: 'finance', name: 'Finance', icon: '▦', tagline: 'Tracks money, costs and simple budgets.' },
  { id: 'research', name: 'Research', icon: '◈', tagline: 'Studies the market, trends and what people want.' },
  { id: 'legal', name: 'Legal', icon: '§', tagline: 'Checks contracts, rights and simple rules.' },
  { id: 'people', name: 'People / HR', short: 'People', icon: '◉', tagline: 'Helps the team and finds the right people for each job.' },
  { id: 'partners', name: 'Partnerships', icon: '⇄', tagline: 'Finds partners and keeps good business friends.' },
  { id: 'events', name: 'Events and Bookings', short: 'Events', icon: '★', tagline: 'Books DJ sets, shows and events for SAV.' },
  { id: 'social', name: 'Social Media', short: 'Social', icon: '◐', tagline: 'Posts, answers comments and grows the pages.' },
  { id: 'data', name: 'Data and Analytics', short: 'Data', icon: '▤', tagline: 'Reads the numbers and shows what works.' },
  { id: 'training', name: 'Training', icon: '✎', tagline: 'Writes short guides so SAV and the team learn faster.' },
  { id: 'security', name: 'Security', icon: '⛨', tagline: 'Keeps accounts, keys and data safe.' },
];

const AGENT_DEFS = [
  { id: 'ceo', name: 'Victoria', role: 'Chief Executive (CEO)', department: 'management', color: 'cyan', initials: 'VI' },
  { id: 'ops', name: 'Eleanor', role: 'Operations Manager', department: 'management', color: 'magenta', initials: 'EL' },
  { id: 'pa', name: 'Charlotte', role: 'Personal Assistant to SAV (PA)', department: 'office', color: 'cyan', initials: 'CH' },
  { id: 'sales', name: 'Oliver', role: 'Sales Lead', department: 'sales', color: 'magenta', initials: 'OL' },
  { id: 'outreach', name: 'Arthur', role: 'Outreach Agent', department: 'sales', color: 'cyan', initials: 'AU' },
  { id: 'accounts', name: 'Ruth', role: 'Account Manager', department: 'sales', color: 'yellow', initials: 'RU' },
  { id: 'marketing', name: 'Harriet', role: 'Growth and Ads Lead', department: 'marketing', color: 'yellow', initials: 'HA' },
  { id: 'cmo', name: 'Priya', role: 'Chief Marketing Officer (CMO)', department: 'marketing', color: 'magenta', initials: 'PR' },
  { id: 'seo', name: 'Miles', role: 'SEO Specialist', department: 'marketing', color: 'cyan', initials: 'MI' },
  { id: 'design', name: 'Beatrice', role: 'Brand Designer', department: 'design', color: 'cyan', initials: 'BE' },
  { id: 'illustrator', name: 'Julian', role: 'Illustrator', department: 'design', color: 'magenta', initials: 'JU' },
  { id: 'dev', name: 'Archie', role: 'Web Developer', department: 'development', color: 'magenta', initials: 'AR' },
  { id: 'appdev', name: 'Colin', role: 'App Developer', department: 'development', color: 'cyan', initials: 'CO' },
  { id: 'qa', name: 'Doris', role: 'QA Tester', department: 'development', color: 'yellow', initials: 'DO' },
  { id: 'content', name: 'Poppy', role: 'Content Producer', department: 'content', color: 'yellow', initials: 'PO' },
  { id: 'writer', name: 'Ernest', role: 'Script Writer', department: 'content', color: 'cyan', initials: 'ER' },
  { id: 'editor', name: 'Hilda', role: 'Video Editor', department: 'content', color: 'magenta', initials: 'HI' },
  { id: 'music', name: 'Freddie', role: 'Music Producer (SAV)', department: 'music', color: 'cyan', initials: 'FR' },
  { id: 'sound', name: 'Rita', role: 'Sound Engineer', department: 'music', color: 'magenta', initials: 'RI' },
  { id: 'playlist', name: 'Oscar', role: 'Playlist Curator', department: 'music', color: 'yellow', initials: 'OS' },
  { id: 'support', name: 'Grace', role: 'Customer Care Lead', department: 'support', color: 'magenta', initials: 'GR' },
  { id: 'helpdesk', name: 'Nora', role: 'Support Agent', department: 'support', color: 'cyan', initials: 'NO' },
  { id: 'finance', name: 'Edward', role: 'Finance Lead', department: 'finance', color: 'yellow', initials: 'ED' },
  { id: 'cfo', name: 'Diana', role: 'Chief Financial Officer (CFO)', department: 'finance', color: 'magenta', initials: 'DI' },
  { id: 'bookkeeper', name: 'Martin', role: 'Bookkeeper', department: 'finance', color: 'cyan', initials: 'MT' },
  { id: 'research', name: 'Henry', role: 'Market Researcher', department: 'research', color: 'magenta', initials: 'HE' },
  { id: 'legal', name: 'Margaret', role: 'Legal Advisor', department: 'legal', color: 'cyan', initials: 'MG' },
  { id: 'people', name: 'Winston', role: 'People and HR Lead', department: 'people', color: 'yellow', initials: 'WI' },
  { id: 'partners', name: 'Florence', role: 'Partnerships Lead', department: 'partners', color: 'magenta', initials: 'FL' },
  { id: 'events', name: 'George', role: 'Events and Bookings Lead', department: 'events', color: 'cyan', initials: 'GE' },
  { id: 'social', name: 'Mabel', role: 'Social Media Manager', department: 'social', color: 'yellow', initials: 'MB' },
  { id: 'data', name: 'Rupert', role: 'Data Analyst', department: 'data', color: 'magenta', initials: 'RP' },
  { id: 'training', name: 'Stanley', role: 'Trainer', department: 'training', color: 'cyan', initials: 'ST' },
  { id: 'security', name: 'Agnes', role: 'Security Lead', department: 'security', color: 'yellow', initials: 'AG' },
];

const COMPANY = {
  name: 'LIXAN.CC',
  founder: 'Anathi Sithole (SAV)',
  family: 'HIVE.IX family',
  tagline: 'An AI company you can open and watch.',
  mission:
    'LIXAN.CC is an AI-run digital company. Each department has its own AI agent. The agents plan, do and review real tasks so SAV can build faster and see the whole business in one place.',
};

const PROGRESS = { queued: 0, planned: 15, doing: 50, review: 80, done: 100 };
const ACTIVE = ['planned', 'doing', 'review'];
const MAX_DONE_TASKS = 150;

const SEED_TASKS = [
  { department: 'sales', title: 'Find 10 new leads for HIVE.IX web design services', description: 'Small businesses and music pages that need a clean website.' },
  { department: 'marketing', title: "Write a 7-day ad plan for SAV's next DJ set", description: 'Short posts and small paid ads for Instagram and TikTok.' },
  { department: 'design', title: 'Make a neon poster concept for the LIXAN.CC launch', description: 'Dark navy background, cyan, magenta and yellow accents, hex logo.' },
  { department: 'development', title: 'Plan the LIXAN.CC landing page sections', description: 'Simple one-page site: hero, departments, agents, contact.' },
  { department: 'content', title: 'Script a 30-second promo video for SAV', description: 'Hook in 3 seconds, show the beat, end with a clear call to action.' },
  { department: 'music', title: 'Draft a beat pack idea for BandLab SAVAGEAGENT45', description: 'Five amapiano-style loops with names and short descriptions.' },
];

/* ------------------------------------------------------------------- AI */

const AI = {
  provider: String(process.env.AI_PROVIDER || 'auto').toLowerCase(),
  openaiKey: (process.env.OPENAI_API_KEY || '').trim(),
  geminiKey: (process.env.GEMINI_API_KEY || '').trim(),
  openaiModel: (process.env.OPENAI_MODEL || 'gpt-4o-mini').trim(),
  geminiModel: (process.env.GEMINI_MODEL || 'gemini-2.0-flash').trim(),
};

function aiMode() {
  if (AI.provider === 'demo') return 'demo';
  if ((AI.provider === 'auto' || AI.provider === 'openai') && AI.openaiKey) return 'openai';
  if ((AI.provider === 'auto' || AI.provider === 'gemini') && AI.geminiKey) return 'gemini';
  return 'demo';
}

function aiInfo() {
  const mode = aiMode();
  if (mode === 'openai') return { mode, label: 'Live AI (OpenAI ' + AI.openaiModel + ')' };
  if (mode === 'gemini') return { mode, label: 'Live AI (Google Gemini ' + AI.geminiModel + ')' };
  return { mode: 'demo', label: 'DEMO mode (scripted replies, no API key)' };
}

async function callOpenAI(system, user) {
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + AI.openaiKey },
    body: JSON.stringify({
      model: AI.openaiModel,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      temperature: 0.7,
      max_tokens: 700,
    }),
    signal: AbortSignal.timeout(AI_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error('OpenAI returned ' + res.status);
  const data = await res.json();
  const text = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
  if (!text) throw new Error('OpenAI gave an empty reply');
  return String(text).trim();
}

async function callGemini(system, user) {
  const url = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(AI.geminiModel) + ':generateContent?key=' + encodeURIComponent(AI.geminiKey);
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      system_instruction: { parts: [{ text: system }] },
      contents: [{ role: 'user', parts: [{ text: user }] }],
      generationConfig: { temperature: 0.7, maxOutputTokens: 800 },
    }),
    signal: AbortSignal.timeout(AI_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error('Gemini returned ' + res.status);
  const data = await res.json();
  const parts = data && data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts;
  const text = Array.isArray(parts) ? parts.map((p) => p.text || '').join('').trim() : '';
  if (!text) throw new Error('Gemini gave an empty reply');
  return text;
}

async function askAI(system, user) {
  const mode = aiMode();
  if (mode === 'openai') return { text: await callOpenAI(system, user), mode: 'openai' };
  if (mode === 'gemini') return { text: await callGemini(system, user), mode: 'gemini' };
  return null;
}

/* --------------------------------------------------------- demo replies */

function shortText(s, n) {
  const t = String(s || '').replace(/\s+/g, ' ').trim();
  return t.length > n ? t.slice(0, n - 1).trim() + '…' : t;
}

function paDigest() {
  const today = dateKey(new Date());
  const active = state.tasks.filter((t) => ACTIVE.includes(t.status));
  const queued = state.tasks.filter((t) => t.status === 'queued');
  const doneToday = state.tasks.filter((t) => t.status === 'done' && t.completedAt && dateKey(t.completedAt) === today);
  const busy = state.agents.filter((a) => active.some((t) => t.agentId === a.id));
  const deptName = (id) => (DEPARTMENTS.find((d) => d.id === id) || {}).name || id;
  const agentName = (id) => (state.agents.find((a) => a.id === id) || {}).name || 'Agent';

  const lines = [];
  lines.push('PA REPORT TO SAV — ' + today);
  lines.push('');
  lines.push('Team: ' + busy.length + ' of ' + state.agents.length + ' agents are working right now. ' + queued.length + ' tasks wait in the queue.');
  lines.push('');
  if (active.length) {
    lines.push('Working now (' + active.length + '):');
    for (const t of active.slice(0, 12)) {
      lines.push('• ' + agentName(t.agentId) + ' (' + deptName(t.department) + '): "' + t.title + '" — ' + t.status);
    }
    if (active.length > 12) lines.push('• …and ' + (active.length - 12) + ' more tasks in progress.');
  } else {
    lines.push('Working now: none. The office is quiet.');
  }
  lines.push('');
  if (doneToday.length) {
    lines.push('Done today (' + doneToday.length + '):');
    for (const t of doneToday.slice(0, 12)) {
      lines.push('• ' + agentName(t.agentId) + ' finished "' + t.title + '"');
    }
    if (doneToday.length > 12) lines.push('• …and ' + (doneToday.length - 12) + ' more tasks done.');
  } else {
    lines.push('Done today: nothing finished yet. I will keep watching.');
  }
  lines.push('');
  if (queued.length) {
    lines.push('Next in queue: "' + queued[0].title + '" for ' + agentName(queued[0].agentId) + '.');
  } else {
    lines.push('Next in queue: nothing. Give me or any agent a task when you are ready.');
  }
  lines.push('');
  lines.push('— Charlotte, your PA');
  return lines.join('\n');
}

function demoReply(agent, task) {
  const t = shortText(task.title, 90);
  const d = shortText(task.description, 140);
  const notes = d ? '\n• Notes I used: ' + d : '';

  if (agent.department === 'office') {
    return 'DEMO REPLY (scripted, no AI key connected)\n\n' +
      'PA note for "' + t + '"' + notes + '\n\n' +
      '• Charlotte is your PA. For the full company report, open the Reports page and click "Ask Charlotte for a report".\n' +
      '• I keep watching every team and will report back to SAV.';
  }

  const byDept = {
    management:
      'Manager plan for "' + t + '"' + notes + '\n\n' +
      '• Goal in one line: finish "' + t + '" this week and make the result easy to check.\n' +
      '• Owners: one task per department, with a clear finish line.\n' +
      '• Check-in: review progress in the Reports page each morning.\n' +
      '• Risk: too many tasks at once. Keep one task per agent.\n' +
      '• Next step: read the other department tasks and mark blockers.',

    sales:
      'Sales action plan for "' + t + '"' + notes + '\n\n' +
      '• Target list: 10 small business owners and 5 music or event pages.\n' +
      '• First message: "Hi [name], I saw your page. We can help you with ' + t.toLowerCase() + '. Can I send a quick idea?"\n' +
      '• Follow up after 2 days. Ask one simple question.\n' +
      '• Track every reply in the task board.\n' +
      '• Next step: send 10 messages today and report the replies.',

    marketing:
      'Ad plan for "' + t + '"' + notes + '\n\n' +
      '• Day 1-2: teaser post with a short clip and one clear line.\n' +
      '• Day 3-4: behind-the-scenes post showing the work.\n' +
      '• Day 5-6: proof post (result, quote or before/after).\n' +
      '• Day 7: clear call to action with one link.\n' +
      '• Budget idea: small daily spend. Stop any ad that does not get clicks.\n' +
      '• Next step: write the Day 1 caption first.',

    design:
      'Design direction for "' + t + '"' + notes + '\n\n' +
      '• Look: dark navy base with cyan, magenta and yellow neon accents, like HIVE.IX.\n' +
      '• Main element: hex logo mark in the centre, big bold title above the fold.\n' +
      '• Type: one heavy headline font, one clean body font. Three lines of text at most.\n' +
      '• Layout: 1080x1350 for feed, 1080x1920 for stories.\n' +
      '• Next step: make two versions and pick the one that reads best on a phone.',

    development:
      'Build plan for "' + t + '"' + notes + '\n\n' +
      '• Step 1: list the sections and the one action a visitor should take.\n' +
      '• Step 2: build the page with plain HTML, CSS and a little JavaScript.\n' +
      '• Step 3: check it on desktop and on a phone.\n' +
      '• Step 4: keep the design dark navy with neon accents and fast loading.\n' +
      '• Next step: write the page skeleton with placeholders first.',

    content:
      'Content draft for "' + t + '"' + notes + '\n\n' +
      '• Hook (0-3s): "This is how we make it." Show the result first.\n' +
      '• Middle (3-20s): three quick beats that show the work.\n' +
      '• End (20-30s): "Follow SAV for more. Link in bio."\n' +
      '• Caption: one short line, three hashtags.\n' +
      '• Next step: record the hook clip on your phone and send it for review.',

    music:
      'Music idea for "' + t + '"' + notes + '\n\n' +
      '• Mood: late-night amapiano, warm log drum, bright shakers.\n' +
      '• Tempo: about 112 BPM. Key: F minor.\n' +
      '• Loop ideas: "Midnight Pulse", "Neon Hex", "Savage Steps", "Jozi Rain", "After Party".\n' +
      '• Upload plan: export clean WAV and MP3, tag BandLab SAVAGEAGENT45.\n' +
      '• Next step: build a 16-bar drum loop and save version 1.',

    support:
      'Support plan for "' + t + '"' + notes + '\n\n' +
      '• Common questions: price, time to finish, and how to get updates.\n' +
      '• Reply style: friendly, short, one clear answer, one next step.\n' +
      '• Example: "Thanks for reaching out! Yes, we can help with this. It takes about X days. Shall I send the details?"\n' +
      '• Save every new question in a simple list.\n' +
      '• Next step: reply to all open messages within one day.',

    finance:
      'Money plan for "' + t + '"' + notes + '\n\n' +
      '• Income: list every expected payment for this task.\n' +
      '• Costs: tools, ads, data, and any paid help.\n' +
      '• Rule: keep costs under 30% of income for this task.\n' +
      '• Keep a simple table: date, item, money in, money out.\n' +
      '• Next step: add this task to the weekly money sheet.',

    research:
      'Research notes for "' + t + '"' + notes + '\n\n' +
      '• Question: what do we need to know before we spend time or money?\n' +
      '• Sources: check 5 pages, 5 posts and 5 comments in the same market.\n' +
      '• Find 3 patterns: what people ask, what they complain about, what they pay for.\n' +
      '• Write the answer in 5 short lines with one link for each claim.\n' +
      '• Next step: pick the one idea that is easiest to test this week.',

    legal:
      'Legal check for "' + t + '"' + notes + '\n\n' +
      '• Who owns the work? Make the owner and the rights clear in writing.\n' +
      '• Use a simple one-page agreement: scope, price, date and payment terms.\n' +
      '• Check music samples and images for rights before you publish.\n' +
      '• Keep a copy of every signed deal in one folder.\n' +
      '• Note: this is a simple check, not formal legal advice.',

    people:
      'People plan for "' + t + '"' + notes + '\n\n' +
      '• List the roles needed for this task and what each person must do.\n' +
      '• Write a short brief that fits on one screen.\n' +
      '• Ask 3 people and pick the one who shows real work.\n' +
      '• Set a start date, a check-in day and a fair pay range.\n' +
      '• Next step: write the one-page brief and share it.',

    partners:
      'Partner plan for "' + t + '"' + notes + '\n\n' +
      '• Target list: 10 people or pages that already serve the same fans.\n' +
      '• Offer: what they get, what SAV gets, and why it is easy to say yes.\n' +
      '• First message: one short line with one clear idea.\n' +
      '• Follow up after 3 days and keep a simple list of replies.\n' +
      '• Next step: send the first 5 messages today.',

    events:
      'Events plan for "' + t + '"' + notes + '\n\n' +
      '• List 10 venues, shows or promoters that fit the SAV sound.\n' +
      '• Send a short pack: a 30-second mix, two photos and one line on the crowd.\n' +
      '• Ask for a date, a fee range and what the venue needs from SAV.\n' +
      '• Track every booking in one list with dates and answers.\n' +
      '• Next step: send the pack to the first 5 names.',

    social:
      'Social plan for "' + t + '"' + notes + '\n\n' +
      '• Post one short clip or picture with a clear first line.\n' +
      '• Write a caption with one question so people comment.\n' +
      '• Answer every comment within a day with a friendly short reply.\n' +
      '• Use 3 to 5 tags that fit the topic, not random tags.\n' +
      '• Next step: make the post and set a reminder to answer comments.',

    data:
      'Data check for "' + t + '"' + notes + '\n\n' +
      '• Pick 3 numbers to watch: views, clicks and sales or replies.\n' +
      '• Write them in a simple table for each day of the week.\n' +
      '• Look for the best day, the best post and the best price.\n' +
      '• Stop anything that gives no result after 7 days.\n' +
      '• Next step: fill in the table for today.',

    training:
      'Training note for "' + t + '"' + notes + '\n\n' +
      '• Goal: learn one skill in 30 minutes a day for 5 days.\n' +
      '• Day 1: read a short guide. Day 2: copy a simple example.\n' +
      '• Day 3: do it alone. Day 4: fix one mistake. Day 5: show the result.\n' +
      '• Write what you learned in 5 lines so you can use it again.\n' +
      '• Next step: pick the first 30-minute lesson.',

    security:
      'Security check for "' + t + '"' + notes + '\n\n' +
      '• Turn on two-step login on every account that holds money or posts.\n' +
      '• Keep keys and passwords out of chats, screens and public files.\n' +
      '• Check who can open each folder and remove people who should not.\n' +
      '• Save a backup of important files in a second place.\n' +
      '• Next step: check the main accounts today.',
  };

  const text = byDept[agent.department] || byDept.management;
  return 'DEMO REPLY (scripted, no AI key connected)\n\n' + text;
}

function demoCeoPlan(goal) {
  const g = shortText(goal, 90);
  return [
    { department: 'management', title: 'Set the plan and weekly targets for: ' + g, description: 'Write 3 clear targets and a check-in time for the team.' },
    { department: 'office', title: 'Make a PA check-in list for: ' + g, description: 'List the people to ask, the questions to ask and the report time.' },
    { department: 'sales', title: 'Find 10 leads and 3 partners for: ' + g, description: 'List the best people to contact and write the first message.' },
    { department: 'marketing', title: 'Write a 7-day promo plan for: ' + g, description: 'Posts, small ads and one clear call to action.' },
    { department: 'design', title: 'Design promo visuals for: ' + g, description: 'One feed post and one story in the LIXAN.CC neon style.' },
    { department: 'development', title: 'Build or update the web page for: ' + g, description: 'One clear page with a simple action button.' },
    { department: 'content', title: 'Plan 3 short videos about: ' + g, description: 'Hook, middle and call to action for each video.' },
    { department: 'music', title: 'Create a sound idea for: ' + g, description: 'Short loop or jingle that fits the SAV sound.' },
    { department: 'support', title: 'Prepare customer replies about: ' + g, description: 'Five common questions and short friendly answers.' },
    { department: 'finance', title: 'Make a simple budget for: ' + g, description: 'Expected income, costs and a safe spending limit.' },
    { department: 'research', title: 'Research the market for: ' + g, description: 'Find what people ask, what they pay and who does it well.' },
    { department: 'legal', title: 'List the legal checks for: ' + g, description: 'Rights, contracts and simple rules to follow.' },
    { department: 'people', title: 'Plan who is needed for: ' + g, description: 'List the roles, duties and a fair pay range.' },
    { department: 'partners', title: 'Find 5 partner ideas for: ' + g, description: 'People or pages that can help reach the same fans.' },
    { department: 'events', title: 'Find 5 event or booking chances for: ' + g, description: 'Venues, shows or promoters to contact.' },
    { department: 'social', title: 'Write the social posts for: ' + g, description: 'Three short posts with captions and a call to action.' },
    { department: 'data', title: 'Pick 3 numbers to track for: ' + g, description: 'Choose the numbers and a simple way to write them down.' },
    { department: 'training', title: 'Write a short guide about: ' + g, description: 'Five simple lessons SAV can learn in 30 minutes a day.' },
    { department: 'security', title: 'Check account safety for: ' + g, description: 'Two-step login, keys and backups for the accounts used.' },
  ];
}

async function generateTaskOutput(agent, task) {
  const mode = aiMode();
  if (mode === 'demo') return { text: demoReply(agent, task), mode: 'demo' };

  const system =
    'You are ' + agent.name + ', the ' + agent.role + ' at LIXAN.CC, an AI-run digital company founded by Anathi Sithole (SAV), a music producer and DJ (BandLab: SAVAGEAGENT45). LIXAN.CC is part of the HIVE.IX family. ' +
    'Write short, practical work output for the task. Use plain, simple English. Give a clear result with 3 to 5 short bullet points and one next step. Keep it under 170 words. Do not use markdown headers.';
  const user = 'Task: ' + task.title + (task.description ? '\nDetails: ' + task.description : '') + '\n\nWrite your work result now.';

  const res = await askAI(system, user);
  if (!res) return { text: demoReply(agent, task), mode: 'demo' };
  return res;
}

async function generateCeoPlan(goal) {
  const mode = aiMode();
  if (mode === 'demo') return { plan: demoCeoPlan(goal), mode: 'demo' };

  const deptIds = DEPARTMENTS.map((d) => d.id).join('|');
  const system =
    'You are Victoria, the CEO agent of LIXAN.CC, an AI-run digital company founded by Anathi Sithole (SAV), music producer and DJ. ' +
    'Break the goal into tasks for the departments. Return ONLY a JSON array. No text before or after. ' +
    'Each item must be an object with keys: "department" (one of ' + deptIds + '), "title" (short, max 90 characters), "description" (one or two simple sentences). ' +
    'Give exactly one task per department, ' + DEPARTMENTS.length + ' items in total. Use plain English.';
  const user = 'Goal from SAV: ' + goal;

  try {
    const res = await askAI(system, user);
    if (!res) return { plan: demoCeoPlan(goal), mode: 'demo' };
    const text = res.text.replace(/```json/gi, '').replace(/```/g, '');
    const start = text.indexOf('[');
    const end = text.lastIndexOf(']');
    if (start < 0 || end <= start) throw new Error('No JSON array in reply');
    const raw = JSON.parse(text.slice(start, end + 1));
    const valid = new Set(DEPARTMENTS.map((d) => d.id));
    const plan = [];
    for (const item of Array.isArray(raw) ? raw : []) {
      if (!item || typeof item !== 'object') continue;
      const dept = String(item.department || '').toLowerCase().trim();
      if (!valid.has(dept)) continue;
      const title = shortText(item.title || '', 110);
      if (!title) continue;
      plan.push({ department: dept, title, description: shortText(item.description || '', 300) });
    }
    if (!plan.length) throw new Error('Empty plan');
    return { plan: plan.slice(0, 24), mode: res.mode };
  } catch (err) {
    console.error('CEO plan AI failed:', err.message);
    return { plan: demoCeoPlan(goal), mode: 'demo', fallback: true };
  }
}

/* ---------------------------------------------------------------- state */

let state = null;
const runtime = new Map(); // taskId -> { ready: boolean }

const iso = () => new Date().toISOString();
const newId = (prefix) => prefix + '_' + crypto.randomBytes(5).toString('hex');
const dateKey = (d) => {
  const x = new Date(d);
  const m = String(x.getMonth() + 1).padStart(2, '0');
  const day = String(x.getDate()).padStart(2, '0');
  return x.getFullYear() + '-' + m + '-' + day;
};

function freshState() {
  const now = iso();
  return {
    version: 1,
    company: COMPANY,
    agents: AGENT_DEFS.map((a) => ({
      ...a,
      status: 'idle',
      statusSince: now,
      currentTaskId: null,
      stats: { done: 0 },
      activity: [],
    })),
    tasks: [],
    events: [],
    createdAt: now,
  };
}

function loadState() {
  try {
    if (fs.existsSync(DATA_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
      if (parsed && Array.isArray(parsed.tasks) && Array.isArray(parsed.agents) && parsed.agents.length) {
        parsed.company = COMPANY;
        for (const def of AGENT_DEFS) {
          const existing = parsed.agents.find((a) => a.id === def.id);
          if (existing) {
            existing.name = def.name;
            existing.role = def.role;
            existing.initials = def.initials;
            existing.color = def.color;
            existing.department = def.department;
          } else {
            parsed.agents.push({ ...def, status: 'idle', statusSince: iso(), currentTaskId: null, stats: { done: 0 }, activity: [] });
          }
        }
        parsed.events = Array.isArray(parsed.events) ? parsed.events : [];
        return parsed;
      }
    }
  } catch (err) {
    console.error('Could not read state file, starting fresh:', err.message);
  }
  return null;
}

let saveTimer = null;
function save() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const tmp = DATA_FILE + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(state, null, 2));
      fs.renameSync(tmp, DATA_FILE);
    } catch (err) {
      console.error('Save failed:', err.message);
    }
  }, 150);
}

const getAgent = (id) => state.agents.find((a) => a.id === id);
const getTask = (id) => state.tasks.find((t) => t.id === id);
const deptOf = (id) => DEPARTMENTS.find((d) => d.id === id) || { id, name: id, icon: '•', tagline: '' };
const deptLabel = (id) => {
  const d = deptOf(id);
  return d.short || d.name;
};

function logAgent(agent, text, taskId) {
  if (!agent) return;
  agent.activity.unshift({ at: iso(), text, taskId: taskId || null });
  if (agent.activity.length > 40) agent.activity.length = 40;
}

function addEvent(type, agent, task, text) {
  state.events.unshift({
    id: newId('e'),
    at: iso(),
    type,
    agentId: agent ? agent.id : null,
    department: agent ? agent.department : null,
    taskId: task ? task.id : null,
    text,
  });
  if (state.events.length > 80) state.events.length = 80;
}

function trimDoneTasks() {
  const done = state.tasks.filter((t) => t.status === 'done');
  if (done.length <= MAX_DONE_TASKS) return;
  const remove = new Set(done.sort((a, b) => String(b.completedAt).localeCompare(String(a.completedAt))).slice(MAX_DONE_TASKS).map((t) => t.id));
  state.tasks = state.tasks.filter((t) => !remove.has(t.id));
}

function createTask({ title, description = '', department, agentId, createdBy = 'Anathi', priority = 'normal', goalId = null }) {
  const cleanTitle = shortText(title, 140);
  if (!cleanTitle) throw new Error('Task title is required');
  const agent = (agentId && getAgent(agentId)) || state.agents.find((a) => a.department === department);
  if (!agent) throw new Error('Unknown department');

  const now = iso();
  const task = {
    id: newId('t'),
    title: cleanTitle,
    description: shortText(description, 1200),
    department: agent.department,
    agentId: agent.id,
    status: 'queued',
    priority,
    createdBy,
    goalId,
    createdAt: now,
    statusSince: now,
    startedAt: null,
    completedAt: null,
    steps: [],
    result: null,
    resultMode: null,
  };
  state.tasks.push(task);
  logAgent(agent, 'New task in queue: "' + cleanTitle + '"', task.id);
  addEvent('task_created', agent, task, agent.name + ' (' + deptLabel(agent.department) + ') got a new task: "' + cleanTitle + '"');
  save();
  return task;
}

/* ---------------------------------------------------------- worker loop */

function pushStep(task, name, at) {
  task.steps.push({ name, at: at || iso() });
}

function startTask(task, agent, nowMs) {
  const at = new Date(nowMs).toISOString();
  task.status = 'planned';
  task.statusSince = at;
  task.startedAt = at;
  task.steps = [];
  pushStep(task, 'planned', at);
  agent.currentTaskId = task.id;
  agent.status = 'working';
  agent.statusSince = at;
  logAgent(agent, 'Started: "' + task.title + '"', task.id);
  addEvent('task_started', agent, task, agent.name + ' started working on "' + task.title + '"');
  save();
}

function startAI(task) {
  if (runtime.has(task.id)) return;
  runtime.set(task.id, { ready: false });
  const agent = getAgent(task.agentId);
  generateTaskOutput(agent, task)
    .then((res) => {
      task.result = res.text;
      task.resultMode = res.mode;
      runtime.set(task.id, { ready: true });
      save();
    })
    .catch((err) => {
      console.error('AI task failed:', err.message);
      task.result = demoReply(agent, task);
      task.resultMode = 'demo';
      runtime.set(task.id, { ready: true });
      addEvent('ai_fallback', agent, task, 'AI call failed for "' + task.title + '". ' + agent.name + ' used a demo reply instead.');
      logAgent(agent, 'AI call failed. Used a demo reply for "' + task.title + '".', task.id);
      save();
    });
}

function advanceTask(task, nowMs) {
  const at = new Date(nowMs).toISOString();
  const agent = getAgent(task.agentId);

  if (task.status === 'planned') {
    task.status = 'doing';
    task.statusSince = at;
    pushStep(task, 'doing', at);
    startAI(task);
    logAgent(agent, 'Doing the work: "' + task.title + '"', task.id);
    save();
    return;
  }

  if (task.status === 'doing') {
    task.status = 'review';
    task.statusSince = at;
    pushStep(task, 'review', at);
    logAgent(agent, 'Finished the draft and sent it for review: "' + task.title + '"', task.id);
    addEvent('task_review', agent, task, agent.name + ' sent "' + task.title + '" for review');
    save();
    return;
  }

  if (task.status === 'review') {
    task.status = 'done';
    task.statusSince = at;
    task.completedAt = at;
    pushStep(task, 'done', at);
    runtime.delete(task.id);
    if (agent) {
      agent.stats = agent.stats || { done: 0 };
      agent.stats.done = (agent.stats.done || 0) + 1;
      agent.currentTaskId = null;
      agent.status = 'done';
      agent.statusSince = at;
      logAgent(agent, 'Completed: "' + task.title + '"', task.id);
      addEvent('task_done', agent, task, agent.name + ' completed "' + task.title + '"');
    }
    trimDoneTasks();
    save();
  }
}

function tick() {
  try {
    const nowMs = Date.now();

    // 1. Give free agents their next queued task and set status lights.
    for (const agent of state.agents) {
      const active = state.tasks.find((t) => t.agentId === agent.id && ACTIVE.includes(t.status));
      if (active) {
        agent.currentTaskId = active.id;
        const wanted = active.status === 'review' ? 'waiting' : 'working';
        if (agent.status !== wanted) {
          agent.status = wanted;
          agent.statusSince = iso();
        }
        continue;
      }
      if (agent.status === 'done' && nowMs - Date.parse(agent.statusSince) < 6000) {
        agent.currentTaskId = null;
        continue;
      }
      const next = state.tasks.find((t) => t.status === 'queued' && t.agentId === agent.id);
      if (next) {
        startTask(next, agent, nowMs);
        continue;
      }
      agent.currentTaskId = null;
      if (agent.status !== 'idle') {
        agent.status = 'idle';
        agent.statusSince = iso();
        save();
      }
    }

    // 2. Move tasks through planned -> doing -> review -> done.
    for (const task of state.tasks) {
      if (task.status === 'planned') {
        if (nowMs - Date.parse(task.statusSince) >= DUR.planned) advanceTask(task, nowMs);
      } else if (task.status === 'doing') {
        const rt = runtime.get(task.id);
        if (!rt) startAI(task);
        else if (rt.ready && nowMs - Date.parse(task.statusSince) >= DUR.doing) advanceTask(task, nowMs);
      } else if (task.status === 'review') {
        if (nowMs - Date.parse(task.statusSince) >= DUR.review) advanceTask(task, nowMs);
      }
    }
  } catch (err) {
    console.error('Worker tick failed:', err);
  }
}

/* -------------------------------------------------------------- helpers */

function decorate() {
  const today = dateKey(new Date());
  const tasks = state.tasks;
  const agents = state.agents.map((a) => {
    const current = a.currentTaskId ? tasks.find((t) => t.id === a.currentTaskId && ACTIVE.includes(t.status)) : null;
    const currentTask = current || tasks.find((t) => t.agentId === a.id && ACTIVE.includes(t.status)) || null;
    return {
      ...a,
      status: currentTask ? (currentTask.status === 'review' ? 'waiting' : 'working') : a.status,
      currentTask: currentTask ? { ...currentTask, progress: PROGRESS[currentTask.status] } : null,
      queueLength: tasks.filter((t) => t.status === 'queued' && t.agentId === a.id).length,
      doneToday: tasks.filter((t) => t.agentId === a.id && t.status === 'done' && t.completedAt && dateKey(t.completedAt) === today).length,
    };
  });

  return {
    now: iso(),
    today,
    company: state.company,
    departments: DEPARTMENTS,
    agents,
    tasks: tasks.map((t) => ({ ...t, progress: PROGRESS[t.status] || 0 })),
    events: state.events.slice(0, 60),
    ai: aiInfo(),
  };
}

function sendJson(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > 100 * 1024) {
        reject(new Error('Request is too large'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch (e) {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

/* ----------------------------------------------------------- API routes */

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.ico': 'image/svg+xml',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
};

function serveStatic(req, res, pathname) {
  let rel = pathname === '/' ? '/index.html' : pathname;
  if (rel === '/favicon.ico') rel = '/favicon.svg';
  let decoded;
  try {
    decoded = decodeURIComponent(rel);
  } catch (e) {
    res.writeHead(400);
    res.end('Bad request');
    return;
  }
  const file = path.resolve(PUBLIC_DIR, '.' + decoded);
  if (!file.startsWith(PUBLIC_DIR + path.sep) && file !== PUBLIC_DIR) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  fs.readFile(file, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }
    const ext = path.extname(file).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
}

async function handleApi(req, res, pathname) {
  const method = req.method || 'GET';

  if (method === 'GET' && pathname === '/api/state') {
    return sendJson(res, 200, decorate());
  }

  if (method === 'GET' && pathname === '/api/health') {
    return sendJson(res, 200, { ok: true, ai: aiInfo() });
  }

  if (method === 'POST' && pathname === '/api/tasks') {
    const body = await readBody(req);
    const title = String(body.title || '').trim();
    if (!title) return sendJson(res, 400, { error: 'Please write a task title.' });
    const department = String(body.department || '').trim();
    const agentId = String(body.agentId || '').trim();
    if (!agentId && !DEPARTMENTS.find((d) => d.id === department)) {
      return sendJson(res, 400, { error: 'Please pick a department.' });
    }
    if (agentId && !getAgent(agentId)) return sendJson(res, 400, { error: 'Unknown agent.' });
    const task = createTask({
      title,
      description: String(body.description || ''),
      department,
      agentId: agentId || null,
      createdBy: 'Anathi',
    });
    return sendJson(res, 201, { task: { ...task, progress: 0 } });
  }

  if (method === 'POST' && pathname === '/api/ceo/plan') {
    const body = await readBody(req);
    const goal = shortText(body.goal || '', 300);
    if (!goal) return sendJson(res, 400, { error: 'Please write a goal for the CEO.' });
    const { plan, mode, fallback } = await generateCeoPlan(goal);
    const ceo = getAgent('ceo');
    const goalId = newId('g');
    const created = [];
    for (const item of plan) {
      const task = createTask({
        title: item.title,
        description: item.description,
        department: item.department,
        createdBy: 'CEO Victoria (goal: ' + shortText(goal, 80) + ')',
        goalId,
        priority: 'high',
      });
      created.push(task);
    }
    if (ceo) {
      logAgent(ceo, 'Broke down goal "' + shortText(goal, 70) + '" into ' + created.length + ' department tasks', null);
      addEvent('goal_planned', ceo, null, 'Victoria (CEO) split the goal "' + shortText(goal, 70) + '" into ' + created.length + ' tasks' + (fallback ? ' (used demo plan because the AI call failed)' : ''));
    }
    save();
    return sendJson(res, 201, { goalId, mode, count: created.length });
  }

  if (method === 'POST' && pathname === '/api/pa/report') {
    const pa = getAgent('pa');
    const report = paDigest();
    if (pa) {
      logAgent(pa, 'Sent a PA report to SAV', null);
      addEvent('pa_report', pa, null, 'Charlotte (PA) sent a company report to SAV');
    }
    save();
    return sendJson(res, 200, { report, at: iso() });
  }

  const requeue = pathname.match(/^\/api\/tasks\/([A-Za-z0-9_]+)\/requeue$/);
  if (method === 'POST' && requeue) {
    const task = getTask(requeue[1]);
    if (!task) return sendJson(res, 404, { error: 'Task not found.' });
    if (ACTIVE.includes(task.status) || task.status === 'queued') {
      return sendJson(res, 409, { error: 'This task is already running or in the queue.' });
    }
    task.status = 'queued';
    task.statusSince = iso();
    task.startedAt = null;
    task.completedAt = null;
    task.steps = [];
    task.result = null;
    task.resultMode = null;
    runtime.delete(task.id);
    const agent = getAgent(task.agentId);
    logAgent(agent, 'Task sent back to the queue: "' + task.title + '"', task.id);
    addEvent('task_requeued', agent, task, 'Anathi sent "' + task.title + '" back to the queue');
    save();
    return sendJson(res, 200, { ok: true });
  }

  return sendJson(res, 404, { error: 'Unknown API route.' });
}

/* -------------------------------------------------------------- server */

const server = http.createServer(async (req, res) => {
  let pathname = '/';
  try {
    pathname = new URL(req.url, 'http://localhost').pathname;
  } catch (e) {
    res.writeHead(400);
    res.end('Bad request');
    return;
  }

  if (pathname.startsWith('/api/')) {
    try {
      await handleApi(req, res, pathname);
    } catch (err) {
      if (!res.headersSent) sendJson(res, 500, { error: err.message || 'Server error' });
      else res.end();
    }
    return;
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405);
    res.end('Method not allowed');
    return;
  }
  serveStatic(req, res, pathname);
});

function seedIfNeeded() {
  if (state.tasks.length || state.events.length) return;
  for (const t of SEED_TASKS) {
    createTask({ ...t, createdBy: 'LIXAN.CC starter list' });
  }
  addEvent('boot', null, null, 'LIXAN.CC opened its doors. Six starter tasks are in the queue.');
  save();
}

state = loadState();
if (!state) {
  state = freshState();
  seedIfNeeded();
}

setInterval(tick, TICK_MS);
tick();

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error('Port ' + PORT + ' is already in use. Change PORT in .env and try again.');
  } else {
    console.error('Server error:', err.message);
  }
  process.exit(1);
});

server.listen(PORT, HOST, () => {
  console.log('LIXAN.CC is open at http://localhost:' + PORT);
  console.log('AI engine: ' + aiInfo().label);
  console.log('Data file: ' + DATA_FILE);
});
