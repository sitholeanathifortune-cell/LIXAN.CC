# LIXAN.CC — AI company office

**An AI company you can open and watch.**

LIXAN.CC is a small web app that shows an AI-run digital company.
Every department has its own room and its own AI agent.
You can watch the agents work, give them tasks, and read their reports.

- **Public landing page (GitHub Pages):** https://sitholeanathifortune-cell.github.io/LIXAN.CC/
- **Repository:** https://github.com/sitholeanathifortune-cell/LIXAN.CC

Founder: Anathi Sithole (SAV), HIVE.IX family.
Music desk supports SAV as a producer and DJ (BandLab: SAVAGEAGENT45).

The GitHub Pages site is only a preview page. The live office app (with the worker loop, the API and saved state) runs on your own PC, because GitHub Pages cannot run a Node.js server.

> If the landing page link shows "Site not found", GitHub has not finished the first build yet. Open the repo, go to the **Actions** tab, and check the run named **Deploy LIXAN.CC landing page to Pages**. If it is queued, wait. If it failed, open it and press **Re-run jobs**. You can also open `docs/index.html` directly in your browser.

## Run it on your PC

Needs Node.js 18 or newer. There are no packages to install (`npm install` is safe to run; it installs nothing extra).

**Option A: run from this repo folder**

```bash
cd lixan
npm install
npm start
```

Then open **http://localhost:3311** in your browser.

**Option B: clone the repo first**

```bash
cd C:\Users\sitho
git clone https://github.com/sitholeanathifortune-cell/LIXAN.CC.git
cd LIXAN.CC
npm install
npm start
```

Then open **http://localhost:3311** in your browser.
In Option B the folder on SAV is `C:\Users\sitho\LIXAN.CC` (the repo root is the app, with no extra `lixan/` folder inside it).

Stop the server with `Ctrl + C`.
State is saved in `data/state.json` inside the app folder, so it survives a restart.
To start clean, stop the server and delete that `data/state.json` file.

Useful settings (optional, in `.env`):
- `PORT` — default `3311`
- `HOST` — default `127.0.0.1` (this PC only)
- `LIXAN_STEP_MS` — speed of one work step in milliseconds. Default `5000` (5 seconds).
  A full task takes about 20 seconds: planned, doing, review, done.

## What you can do

- **Reception** — see every agent, the status light, the current task and the live activity feed.
- **Office** — one room per department, one desk per agent. Working desks glow.
- **Tasks** — give a task to a department or agent, or give a big goal to the CEO (Victoria).
  Victoria splits the goal into one task for each department.
  The board shows tasks in queue, planned, doing, in review and done.
  Click any task to read the work result, or to run it again.
- **Company** — company name, logo mark, mission, departments and agents.
- **Reports** — what each agent did today, what it is working on now, today's company log, and a **PA report to SAV** from Charlotte (PA) with one button click.
- Click any agent to open a panel with details, current task, queue and recent activity.

The server runs a worker loop every second.
Each agent does one task at a time.
A task moves through four steps with times: **planned → doing → review → done**.

Departments and agents (19 departments, 34 agents):

| Department | Agents |
|---|---|
| Management / CEO | Victoria (CEO), Eleanor (Operations Manager) |
| Office / PA | Charlotte (Personal Assistant to SAV) |
| Sales | Oliver (Sales Lead), Arthur (Outreach Agent), Ruth (Account Manager) |
| Marketing and Ads | Harriet (Growth and Ads Lead), Miles (SEO Specialist), Priya (Chief Marketing Officer) |
| Design | Beatrice (Brand Designer), Julian (Illustrator) |
| Development / Web | Archie (Web Developer), Colin (App Developer), Doris (QA Tester) |
| Content and Video | Poppy (Content Producer), Ernest (Script Writer), Hilda (Video Editor) |
| Music | Freddie (Music Producer), Rita (Sound Engineer), Oscar (Playlist Curator) |
| Support / Customer Care | Grace (Customer Care Lead), Nora (Support Agent) |
| Finance | Edward (Finance Lead), Martin (Bookkeeper), Diana (Chief Financial Officer) |
| Research | Henry (Market Researcher) |
| Legal | Margaret (Legal Advisor) |
| People / HR | Winston (People and HR Lead) |
| Partnerships | Florence (Partnerships Lead) |
| Events and Bookings | George (Events and Bookings Lead) |
| Social Media | Mabel (Social Media Manager) |
| Data and Analytics | Rupert (Data Analyst) |
| Training | Stanley (Trainer) |
| Security | Agnes (Security Lead) |

## How to add an AI key

The agents work with OpenAI or Google Gemini. Pick one key.

1. Copy `.env.example` to `.env` in the app folder.
2. Put your key in `.env`:

```env
OPENAI_API_KEY=your_key_here
# or
GEMINI_API_KEY=your_key_here
```

3. Optional: set `OPENAI_MODEL`, `GEMINI_MODEL` or `AI_PROVIDER` (`openai`, `gemini`, `auto`, `demo`).
4. Save `.env` and restart the server with `npm start`.

Never paste your key in chat and never commit `.env`. `.env` is in `.gitignore`, so it stays on your PC. `data/state.json` is also ignored and stays off GitHub.

The badge in the top right of the app shows which mode is active:
- Yellow: **DEMO MODE — scripted AI replies**
- Green: **Live AI (OpenAI …)** or **Live AI (Google Gemini …)**

If a live AI call fails, the agent uses a demo reply and the app logs it. The office keeps running.

## What works in DEMO mode (no key)

Everything runs and can be watched without paying anything:

- All 34 agents, rooms, desks, status lights, progress bars and animations.
- The worker loop and the four task steps with times.
- Six starter tasks on first start, so the office is busy right away.
- Creating tasks from the form, for a department or a specific agent.
- CEO goal breakdown into 19 department tasks (scripted plan).
- Task result text (scripted smart reply per department, marked "DEMO REPLY").
- Agent panel, task details, daily Reports page, live activity feed.
- Saving state to `data/state.json` and restoring it after a restart.

In DEMO mode the replies are fixed scripts. They do not think and they do not touch outside tools.
The CEO plan is also a script.

## What the agents cannot do yet

Agents only write text results inside the app.
They do not send email, post to social media, publish ads, change websites, upload music, or move money.
For real work outside the screen, the agents need:
- an AI key (OpenAI or Gemini), and
- a connection to the real tool, for example Gmail, GitHub, Meta Ads, Google Calendar or BandLab.

## Files

```
.
├── server.js         Node.js server: static files, API, worker loop, AI provider
├── package.json      npm start script (no dependencies)
├── .env.example      template for keys and settings
├── .gitignore        keeps .env and data out of git
├── README.md         this file
├── .github/
│   └── workflows/
│       └── pages.yml GitHub Actions workflow that deploys docs/ to GitHub Pages
├── docs/
│   ├── index.html    public landing page for GitHub Pages
│   └── .nojekyll     tells Pages to serve the files as they are
├── public/
│   ├── index.html    dashboard page
│   ├── styles.css    dark neon theme (cyan, magenta, yellow on navy)
│   ├── app.js        dashboard logic (plain JS, no build step)
│   └── favicon.svg   neon hex logo mark
└── data/             created at runtime: state.json (not on GitHub)
```

## API (for your own tools)

- `GET /api/state` — full company state (agents, tasks, events, AI mode)
- `GET /api/health` — server and AI mode check
- `POST /api/tasks` — body: `{ "title": "...", "description": "...", "department": "sales", "agentId": "sales" }`
  (`agentId` is optional; department is one of the 19 departments, for example management, office, sales, marketing, design, development, content, music, support, finance, research, legal, people, partners, events, social, data, training, security)
- `POST /api/ceo/plan` — body: `{ "goal": "..." }`
- `POST /api/pa/report` — Charlotte (PA) writes a report to SAV about the whole company
- `POST /api/tasks/:id/requeue` — send a finished task back to the queue

## Safety

This app lives in its own folder and does not touch HIVE.IX files, OBS or any live stream.
It only listens on `127.0.0.1` by default, so other devices cannot reach it.
