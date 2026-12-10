# Lesson 1: What a website is made of, colours, dark mode, and tests

*(About a 10-minute read. I wrote this from my own knowledge, not from a course.)*

## 1. A website is three kinds of files

Think of your dental clinic website as a **clinic building**:

| Part | Building analogy | What it does on the website |
|---|---|---|
| **HTML** | The walls and rooms | The content and structure: headings, paragraphs, buttons, images |
| **CSS** | Paint and decoration | How things look: colours, sizes, spacing, fonts |
| **JavaScript (JS)** | The electrics | Things that *do* something: a button that switches dark mode |

Your **browser** (Chrome, Safari) is the builder. It gets these files from the internet and builds the page on your screen.

**Next.js** is a toolkit that produces these files for us. **Tailwind** is a shortcut for writing CSS: instead of writing paint rules by hand, you put short labels on things, like `bg-surface` ("background = surface colour").

## 2. Colours and design tokens

Say your clinic's brand colour is a specific teal. A computer writes that colour as a code, like `#1a7f7f`.

**The bad way, which AI agents do all the time:** paste `#1a7f7f` into 50 different places. When the brand changes, you hunt down all 50, miss 3, and the site looks inconsistent. Agents also grab ready-made colours like `bg-emerald-500` ("emerald green, shade 500") because they're quick, so every page ends up a slightly different green.

**The good way, design tokens:** give each colour a **name**, define it **once** in **one file**, and use only the name everywhere else.

- `surface` means "the background of cards and boxes"
- `critical` means "the red for serious problems"
- `primary` means "our brand teal"

These are called **semantic** tokens, meaning the name says what the colour is **for**, not what it looks like. "critical", not "red". Change the colour in one file and the whole site updates.

**Our rules in this project:**
1. All real colour codes live in **one file only**: `tokens.css`.
2. We **removed Tailwind's ready-made colours**, so if anyone (human or AI) writes `bg-emerald-500`, nothing happens. No colour appears, so the mistake shows up straight away.

That's also the "Design Check" feature we'll build later: it catches *other* websites making this exact AI mistake.

## 3. Dark mode

Each colour name holds **two paints**: a day version and a night version. For example, `surface` is white by day and dark grey by night.

The browser picks one based on a setting:
- **By default, it follows your device.** If your phone is in dark mode, the site is dark.
- **The button overrides it.** Click it and the site switches. Your choice is saved in **localStorage**, a small notebook your browser keeps for each website, so it remembers next time.

## 4. The "flash" problem

When you open a website, the browser receives the files **in order**:
1. First the main page (HTML), and it **starts drawing straight away**.
2. Then, a moment later, the big JavaScript files (the "electrics", including our dark-mode button).

If the "this person chose dark mode" instruction were only in step 2, you'd see the page **bright for a split second, then it switches to dark**. That blink is the **flash**. It looks cheap and broken.

**Our fix:** a tiny instruction at the **very top** of the main page (the part called the `<head>`). It reads the notebook ("did they choose dark?") **before anything is drawn**. So the first thing you see is already right.

## 5. Tests: robots that check our work

A **test** is a small program that checks automatically that something works. It's a robot inspector.

| Type | What it is | Our example |
|---|---|---|
| **Unit test** | Checks one small piece on its own | "Does any file outside `tokens.css` contain a raw colour code?" |
| **End-to-end (e2e) test** | A robot opens a **real browser** and clicks like a person | "Click the dark-mode button. Did the page actually turn dark?" |
| **CI** (Continuous Integration) | GitHub runs **all** the robots every time someone proposes a change | The green ✅ ticks on PR #1 |

A **PR (pull request)** is a proposed change waiting for review: "here's what I changed, please check it before it goes into the main project." That's how teams like Spektra work.

## 6. The most important idea: a test must be able to FAIL

Think of a **smoke detector** in the clinic.

- If its battery is dead, it **never beeps**.
- "No beep" then looks exactly the same as "no fire".
- So you press its **test button** to check it can actually beep.

In our project:
- The **scanner** is the smoke detector. It looks for raw colour codes.
- **Test A** (scan every file): "no alarm anywhere in the building." ✅
- **Test B** (the sample test) is **pressing the test button**: we hold a known bad thing (`#fff`, `bg-emerald-500`) in front of the scanner and check that it beeps.

Without Test B, a broken scanner would find nothing, Test A would pass, and we'd wrongly think everything was fine. **A test that only passes proves nothing.** That's the exact sentence from the Spektra job post.

I also **lit a match on purpose**: I put `bg-emerald-500` into a real page, watched the test go red ❌, then removed it. That proves the alarm works for real.

**The dark-mode flash test does the same trick:** the robot **cuts the electricity** (blocks all the JavaScript files) and reloads the page. Only the tiny note at the top can still work. If the page is still dark, the note does its job on its own. When I deleted the note on purpose, that test failed, which is what we wanted to see.

---

## Hands-on (2 minutes, no code)

1. On your phone, **turn dark mode on** in settings.
2. Open **your dental clinic website** and any big site (for example YouTube).
3. Notice: does each site go dark on its own? Do you see a bright **flash** when the page loads?

Tell me what you saw on your clinic site. It's real data for us later.
