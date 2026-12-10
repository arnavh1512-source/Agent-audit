# Lesson 4: The checks, how we spot mistakes on a page

## The big idea
The crawler from Lesson 3 is the **postman** who collects the pages. The **checks** are the **inspectors**: they look at each page and write down what's wrong. Each check looks for **one** specific mistake, and we have 37 of them.

## What a check actually looks at
Every web page has two parts:
- **What you see:** words, pictures, buttons.
- **Hidden labels for machines:** things like the page title (the text in the browser tab and the blue link on Google), a short description for search results, and tags that say "this page is in English" or "this page is built for phones".

AI coding agents often get the visible part right and **forget or mess up the hidden labels**, because nobody looks at them. That's what most of our checks catch.

## Two kinds of checks

**1. Page checks: one page at a time.** Like checking each room of a house. Examples:
- **No title:** the page has no name in Google or the browser tab.
- **Images without alt text:** blind users hear nothing for that picture, because the screen reader has nothing to say.
- **Alt text like "IMG_2041.jpg":** the AI filled in the file name instead of describing the picture.
- **Hidden from Google ("noindex"):** a label telling Google "don't show this page". Agents often copy it from a test setup and forget to remove it. The whole site can vanish from search!
- **No mobile tag (viewport):** on phones the page shows up tiny, like a desktop page shrunk down.

**2. Site checks: the whole site together.** Like checking the whole house, not just one room. Examples:
- **Duplicate titles:** 5 pages all called "Home". You can only spot that by comparing pages.
- **Broken links:** a link that leads to a "page not found".
- **No sitemap:** no list of pages to give to Google.
- **No HTTPS:** the browser shows "Not secure".

## How serious is each mistake?
Every issue gets one of three labels:
- 🔴 **Critical:** really hurts. For example: hidden from Google, broken pages, no HTTPS.
- 🟡 **Warning:** should be fixed. For example: missing description, images without alt text.
- 🔵 **Info:** nice to fix. A small improvement.

## The most important rule: checks are "pure"
A check **only looks at the page it's given**. It never goes on the internet, never guesses, and never uses chance.

Think of a **maths exam marker with an answer key**. Give them the same answer sheet twice, and they give the same marks twice. That makes checks:
- **Easy to test:** we keep fake web pages in the project, called **fixtures**.
- **Trustworthy:** the same page always gets the same result.

## Testing in both directions
For every check we prove two things:
1. **A broken fixture page** gives **exactly** the mistakes we planted. Not "some mistakes", but the exact list.
2. **A clean fixture site** gives **zero** mistakes.

Why both? Remember the patient test from Lesson 2. A checker that shouts "mistake!" about everything would pass test 1 but fail test 2. A checker that says nothing would pass test 2 but fail test 1. Only a correct checker passes both.

## Real AI mistakes our checks taught us (from the mistakes log)
- **#6:** the AI read a little picture's label (an SVG title) as the **page** title. The fix: only read the real title in the page's top section.
- **#5:** the AI treated a harmless setting ("don't show big image previews") as "hide this whole page from Google". That would have shown a false 🔴 Critical to users.
- **#13:** the Design Check thought `#fff` in some code was a colour, when it was actually a page section's name.

Each one was caught by a test, fixed, and logged.

## Try it yourself (2 minutes)
1. On a computer, open your clinic site (or any site). Right-click → **View page source**.
2. Press Ctrl+F and search for **`<title>`**. That's the page's name for Google.
3. Search for **`description`**. That's the summary under the link in Google.
4. Search for **`viewport`**. If it's missing, the site looks tiny on phones.

You just did three of our checks by hand!
