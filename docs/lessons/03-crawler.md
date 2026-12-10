# Lesson 3: How the crawler walks through a website

## The big idea
When you paste a website into Agent Audit, it doesn't just look at one page. It walks through the site page by page, like a person clicking every link, and checks each page it reaches. The part that does this walking is called the **crawler**.

## Think of it like a postman with a list
Picture a postman given a new neighbourhood. He has:

1. **A to-do list:** houses he still has to visit. It starts with just one address: the page you typed in.
2. **A done list:** houses he's already visited, so he never knocks twice.
3. **A map:** at every house, he notes the addresses of the neighbours it points to and adds new ones to the bottom of his to-do list.

That's exactly how our crawler works:
- It opens your first page and reads every **link** on it (links are the clickable bits that go to other pages).
- New links go to the bottom of the to-do list.
- It takes the next one from the top, opens it, and repeats.

Because it always takes from the top and adds to the bottom, it visits pages **closest to the home page first** (Home → About, Services, Contact → the pages those link to). This is called **breadth-first**: finish one level before going deeper.

## The rules that keep it polite and safe

**1. Stay on the same website.**
If your dental clinic site links to Instagram or Google Maps, the crawler does **not** follow it. We're auditing your site, not the whole internet.

**2. Stop at 30 pages.**
Some sites have thousands of pages. A cap keeps every audit fast and fair, and keeps our server from being overloaded.

**3. Read the house rules first (robots.txt).**
Most websites have a small file at `/robots.txt`. It's like a sign on the gate: "Bots welcome, but don't go into /admin."
- Our crawler reads this sign **before** visiting anything, and obeys it.
- If the sign is missing, it can go anywhere.
- If the website is broken when we ask for the sign, we **stop**. When in doubt, don't enter. (Google does the same.)

**4. Wear a name tag (user agent).**
Every visit says who we are: "AgentAuditBot", plus a link to a page explaining the bot. Site owners can see who visited and why. Hiding who you are is what bad bots do.

**5. A few at a time, not all at once.**
The crawler visits a handful of pages at the same time, not 30 at once. Like the postman with a couple of helpers, not a crowd banging on every door. This is quicker than one at a time but doesn't overload the site.

**6. Don't count the same page twice.**
Sometimes two different addresses show the same page, like `/home` and `/`. The crawler notices this and counts it once. (This was a real bug the AI made: mistake #4 in our log!)

**7. Every visit goes through the safe gate.**
Remember Lesson 2? Every single page the crawler opens goes through our **safe fetch** gate, so even a sneaky link can't trick our server into visiting somewhere private.

## Example from your project
Say you audit your dental clinic site:
1. Read `clinic.com/robots.txt` → allowed.
2. Visit the home page → find links to About, Treatments, Contact, Instagram.
3. Instagram is skipped (different site). The other 3 go on the to-do list.
4. Visit About, Treatments, Contact → find more links → keep going…
5. Stop when the to-do list is empty **or** we hit 30 pages.
6. Hand every page to the **checks** (next lesson), which look for mistakes.

While this happens, the screen shows a live counter of pages checked. That's the crawler reporting back as it goes.

## Try it yourself (2 minutes)
1. Open this in your browser: **ai-crawler-seven.vercel.app/robots.txt**. That's our own "sign on the gate".
2. Now open **google.com/robots.txt**, a much bigger sign with lots of "don't go here" rules.
3. Go to **ai-crawler-seven.vercel.app/audit**, audit any small website, and watch the page counter go up as the crawler walks.
