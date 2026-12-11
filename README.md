# Apply

A calm, phone-first job application kit. Add it to your phone's home screen and it works like an app.

- **Apply**: roles to apply for, best matches first.
- **Apply pack** per role: 1) cover letter, 2) form questions, 3) tap-to-copy details, with **Open job** and **Mark applied** fixed at the bottom.
- **Tracker**: statuses, plus a follow-up nudge 7 days after applying.
- **Claude drafting** with no API key: the app copies a prompt built from your CV and the role, opens Claude, and you paste the reply back.
- Light and dark mode, works offline.

## How it's built

Plain HTML, CSS and JavaScript in `docs/`. No build step, no accounts, no database.

- `docs/jobs.json` is the list of roles. Add new roles here (a commit redeploys the app).
- Your profile, letters, answers and statuses are stored **only on your phone** (localStorage). Use Profile → Save backup to keep a copy.
- Personal details are never committed to this repo. They are loaded once from a private setup link (`/#setup=…`) that is decoded in the browser.

## Role entry format (`docs/jobs.json`)

```json
{ "id": "company-role", "title": "", "company": "", "where": "City · hybrid", "pay": "", "url": "https://…", "fit": 80, "why": "One line on why it fits", "added": "YYYY-MM-DD", "checked": "YYYY-MM-DD" }
```

## Hosting

Live at https://apply-kit-pied.vercel.app. The Vercel project proxies the files in `docs/` straight from this branch on GitHub, so any push goes live within about 5 minutes, with no build. (`vercel.json` in the repo is for a normal Git-linked Vercel project, if one is set up later.)
