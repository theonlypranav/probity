# Probity

[![Probity home page: Know who you're paying](docs/hero.png)](https://probity-dusky.vercel.app/#home)

**Checks that a new vendor is who they say they are, before anyone pays them.**

**[Open the live demo, with Gemini](https://probity-dusky.vercel.app)** · [Browser-only copy, no AI](https://theonlypranav.github.io/probity/) · [Download test documents](https://probity-dusky.vercel.app/packs/probity-test-documents.zip) · [Process map and assumptions](docs/process-map.md)

![Probity checks a clean vendor and approves it](public/clips/clean.gif)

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

4. **The vendor replies later.** Press **Add vendor reply** on any case that is not rejected, and add a message, a corrected detail or a new document. The same case continues and every check runs again. A new document cannot clear a Risk concern, and new bank details on an approved vendor go to Risk first, because that is a common payment fraud.

## Start from a messy folder
In **Check a vendor**, choose **Messy folder** and pick files in any order, with any names: PDFs, photos, Word files, emails saved as text. AI says what each file is and copies what it states. Plain code then fills in the form, lists what was not given, points out values that disagree, and drafts a message asking for the rest. Nothing is approved here: you check the form and press **Check this vendor**, and the same fixed rules run. **Try a sample messy folder** shows it.

A Google Drive folder link works too, once a key is set:
1. In [Google Cloud](https://console.cloud.google.com/), turn on the **Google Drive API** and create an API key that is allowed to use only that API.
2. Add it in Vercel as `GOOGLE_DRIVE_KEY` and redeploy.
3. Share the Drive folder as **Anyone with the link**. Probity can only read it, and only folders shared that way.

## Try it
To watch it run by itself, press **Walk me through**. It takes about a minute.

To try it yourself:

1. Open the live demo and press **Check a vendor**. **Fill mock info** adds the details and documents of a made-up vendor.
2. Pick a ready-made vendor, or download the test documents and upload a folder. `registration-form.pdf` fills in the details.
3. `START-HERE.pdf` lists the result to expect for each folder.

## Where it can run
| | GitHub Pages | Vercel with a Gemini key | Vercel with Gemini and Supabase |
|---|---|---|---|
| Rules, live stages, dashboard, instructions | Yes | Yes | Yes |
| Reads scans and photos with AI | No | Yes | Yes |
| Google Drive folder links | No | With a Drive key | With a Drive key |
| Vendors are saved | In your browser | In your browser | In a shared database |

GitHub Pages cannot keep a key secret, so it reads only PDFs that contain text.

## Run it on your computer
Needs Node 20.9 or newer.

    npm install
    npm run dev

Open http://localhost:3000. With no key it reads PDFs that contain text. Put `GEMINI_API_KEY=...` in a file named `.env.local` to turn on AI reading.

## Put it on Vercel
1. Create a free API key in [Google AI Studio](https://aistudio.google.com/apikey). Do not turn on billing. Use made-up documents only, because Google may use free-tier content to improve its products.
2. [Import this repository into Vercel](https://vercel.com/new/import?s=https://github.com/theonlypranav/probity). Keep the default settings.
3. Add one environment variable, `GEMINI_API_KEY`, and deploy.
4. Open the link in a private window. The bottom of the dashboard must say **Gemini**.

**Optional shared database:** create a Supabase project, run `supabase/schema.sql` in its SQL editor, add `SUPABASE_URL` and `SUPABASE_SECRET_KEY` in Vercel, and redeploy. Everyone with the link then sees and can reset the same vendors.

## Update the GitHub Pages demo
    npm run build:pages    # writes the browser-only version to out/

Then push the contents of `out/` to the `gh-pages` branch.

## Tests
    npm test          # 41 tests, using the real sample PDFs
    npm run stress    # 300 broken and 100 good vendors

Latest result: 0 of 300 broken vendors approved, 93 of 100 good vendors approved without help. The seven it stopped had shortened names. This tests the rules, not how well AI reads a scan, and the test was written alongside the rules.

## Where things are
| File | What it does |
|---|---|
| `lib/engine.ts` | Every check and the decision. No AI |
| `lib/read.ts` | Reads documents with Gemini, checked against the PDF's own text |
| `lib/instruct.ts` | Turns an instruction into a rule, and enforces the limits |
| `lib/impact.ts` | Replays past vendors to show what a rule would change |
| `lib/handlers.ts` | Every request, shared by the server and the browser-only version |
| `lib/pipeline.ts` | Runs the stages live and saves the result |
| `lib/store.ts` | Keeps vendors in the browser or in Supabase |
| `docs/process-map.md` | Process map and assumptions |
