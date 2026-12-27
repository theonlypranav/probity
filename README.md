# Probity

**Checks that a new vendor is who they say they are, before anyone pays them.**

**[Open the live demo](https://theonlypranav.github.io/probity/)** · [Download test documents](https://theonlypranav.github.io/probity/packs/probity-test-documents.zip) · [Process map and assumptions](docs/process-map.md)

Built for Zamp's AI Solutions Analyst case study, problem PS-2: vendor onboarding, from submission to approval.

## The case study
The official brief is on Zamp's site: **[AI Solutions Analyst case study (PDF)](https://zamp-analyst-careers.zampapps.com/assets/asa-case-study.pdf)**. In short, PS-2 asks for a process that takes a vendor's submission, marks it approved, pending or rejected with visible reasoning, and says what is needed when it is not approved.

## What it does
A vendor's form and documents go in. One status comes out, with every reason visible and a drafted message.

| Status | Meaning |
|---|---|
| Approved | Every check passed, or an approved rule covers the case |
| Needs attention | No rule fits, so it stops and asks Finance |
| Pending | Waiting on the vendor or on Risk |
| Rejected | Risk confirmed fraud |

When no rule covers a case, Finance answers in plain English, sees which vendors the new rule would change, and approves it. Some limits cannot be changed by any instruction.

### Edge cases
1. **A trade name that differs from the legal name** is explained by the GST certificate and approved.
2. **A bank account shared with a vendor that is still pending** goes to Risk. Checking only approved vendors would miss it.
3. **A sole proprietor's personal bank account** has no rule, so it stops, asks, and learns. A similar vendor then passes, and one with an account in someone else's name still stops.

## Try it
1. Open the live demo and press **Check a vendor**.
2. Pick a ready-made vendor, or download the test documents and upload a folder. `registration-form.pdf` fills in the details.
3. `START-HERE.pdf` lists the result to expect for each folder.

## Two versions
| | GitHub Pages demo | With a server |
|---|---|---|
| Rules, live stages, dashboard, instructions | Yes | Yes |
| Reads PDFs that contain text | Yes | Yes |
| Reads scans and photos with Gemini | No | Yes, with a key |
| Vendors are saved | In your browser only | In Supabase |

GitHub Pages cannot run a server or keep a key secret, so the public demo runs in your browser and nothing you upload leaves it.

## Run it on your computer
Needs Node 20.9 or newer.

    npm install
    npm run dev

Open http://localhost:3000. With no keys it reads PDFs that contain text and keeps data in memory.

## Put the full version online
1. **Supabase:** create a project. Open SQL Editor, paste `supabase/schema.sql` and run it. From the API settings copy the project URL and a secret (server) key.
2. **Gemini:** create an API key in Google AI Studio.
3. **GitHub:** push this folder to a repository. `.gitignore` keeps keys out.
4. **Vercel:** import the repository and add these environment variables, then deploy:
   - `GEMINI_API_KEY`
   - `SUPABASE_URL`
   - `SUPABASE_SECRET_KEY`
   - `GEMINI_MODEL` (optional, defaults to `gemini-3.5-flash`)
5. Open the link in a private window. The bottom of the dashboard must say **Gemini** and **Supabase**. Press **Reset demo** and run every test vendor once.

Supabase is required online: without it, each server copy has its own memory and vendors will seem to disappear. Anyone with the link can run or reset the demo, so set a spending limit on the Gemini key.

## Update the GitHub Pages demo
    npm run build:pages    # writes the browser-only version to out/

Then push the contents of `out/` to the `gh-pages` branch.

## Tests
    npm test          # 20 tests, using the real sample PDFs
    npm run stress    # 300 broken and 100 good vendors

Latest result: 0 of 300 broken vendors approved, 90 of 100 good vendors approved without help. The ten it stopped had shortened names. This tests the rules, not how well AI reads a scan, and the test was written alongside the rules.

## Where things are
| File | What it does |
|---|---|
| `lib/engine.ts` | Every check and the decision. No AI |
| `lib/read.ts` | Reads documents with Gemini, checked against the PDF's own text |
| `lib/instruct.ts` | Turns an instruction into a rule, and enforces the limits |
| `lib/impact.ts` | Replays past vendors to show what a rule would change |
| `lib/handlers.ts` | Every request, shared by the server and the browser-only version |
| `lib/pipeline.ts` | Runs the stages live and saves the result |
| `lib/store.ts` | Supabase or memory |
| `docs/process-map.md` | Process map and assumptions |
