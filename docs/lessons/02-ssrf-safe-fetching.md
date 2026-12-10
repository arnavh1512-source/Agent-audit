# Lesson 2: How our server visits websites safely (SSRF)

*(About a 10-minute read, written from my own knowledge.)*

## 1. What actually happens when you click "Audit"

You type `https://yourdentalclinic.com` into our site. **Your phone does not visit the clinic site. Our server does.**

A **server** is just a computer somewhere else (for us, at Vercel) that runs our code all day. It goes to the clinic website, downloads the pages, checks them, and sends you the report.

Picture our server as a **receptionist at a big office building**. Visitors hand her a slip with a phone number. She calls it, writes down what she hears, and gives the visitor a summary.

## 2. The danger: the building has private rooms

Inside the building there are **internal phone lines** that outsiders can't dial: the manager's safe, the HR files, the alarm control panel. Outsiders are blocked at the front door, but **the receptionist is already inside**.

So a sneaky visitor writes **"extension 0: the safe"** on the slip. If she calls it without thinking and reads back the answer, the visitor just reached the safe *through her*.

That's **SSRF**: **S**erver-**S**ide **R**equest **F**orgery. It means **tricking a server into visiting something for you that you could never reach yourself.**

Real "private rooms" for a server:
- **`127.0.0.1` / `localhost`** means "**myself**". It's the server's own internal programs, such as its database.
- **`10.x.x.x`, `192.168.x.x`, `172.16–31.x.x`** are private office networks.
- **`169.254.169.254`** is a special address on cloud servers that can hand out **secret keys**. This is the famous one: real companies have been hacked through SSRF this way.

## 3. Names and numbers (DNS)

Websites have **names** (`google.com`) but computers connect to **numbers**, called **IP addresses** (like `142.250.x.x`).
**DNS** is the **phonebook** that turns a name into a number.

**Here's the trap:** a hacker can buy a normal-looking name, `totally-safe-site.com`, and put a **private number** (`127.0.0.1`) next to it in the phonebook. The name looks fine, the number is the safe. **So we must check the number, not just the name.**

## 4. Our 13 protections

| # | Protection | Receptionist analogy | Stops |
|---|---|---|---|
| 1 | Only `http://` and `https://` | Only normal phone calls. No "read me the file on your desk" (`file://`) | Reading files on our own computer |
| 2 | No username/password inside the link | Refuse slips that say "log in as admin with password…" | Sneaking logins in |
| 3 | Only ports 80 and 443 | Only call the **main reception line**, never other extensions | Poking at hidden internal services |
| 4 | **Look up the number and check it isn't private**, every number the name has | Check the phonebook before dialing | The "extension 0" trick |
| 5 | **Dial the exact number we checked** ("pinning") | Don't look the number up a second time | **DNS rebinding** (explained below) |
| 6 | Redirects: max 5, **check each new address again** | "Please call this other number instead": check that number too | A public site forwarding us to `localhost` |
| 7 | Timeout: hang up after 8 seconds | Don't stay on hold forever | Slow sites tying us up |
| 8 | Stop reading after 2 MB | Don't read a 10,000-page fax | Huge downloads crashing us |
| 9 | Max 30 pages, same website only | Only call numbers for *that* company | Our crawler wandering off across the internet |
| 10 | Respect `robots.txt` | Obey the "no robots in this room" sign on the door | Being rude to websites |
| 11 | Clear name: `AgentAuditBot` | Introduce herself honestly when calling | Looking like a sneaky scraper |
| 12 | Rate limit: 5 audits per hour per visitor | One person can't hand her 1,000 slips | People using us to flood others, or running up our bill |
| 13 | Show scraped text as **plain text** | Write down what she heard; never *obey* it | A hacked page running code on our report page |

### Two sneaky tricks worth remembering

**DNS rebinding (why #5 matters):** the hacker's phonebook says "public number" when we **check**, then switches to "`127.0.0.1`" a split second later when we **dial**. If we look the number up twice, we get fooled. So we look it up **once**, check it, and dial **exactly that number**.

**Disguised numbers:** `127.0.0.1` can be written in strange ways that still mean "myself": `2130706433`, `0x7f000001`, `::1`, `::ffff:127.0.0.1`. Hand-written checks miss these. That's why we use a **well-tested library** (`ipaddr.js`) instead of writing our own. It's also a rule in `AGENTS.md`.

## 5. How we'll prove it works (tests in both directions)

- **A list of attack links**, every one of which must be **blocked**: `http://127.0.0.1`, `http://169.254.169.254`, `file:///etc/passwd`, `http://2130706433`, `http://[::1]`, a link with a password in it, a weird port.
- **The redirect trick:** a fake "public" site that forwards to `localhost` must be blocked at the **second** step.
- **The rebinding trick:** a fake phonebook that gives different answers each time. We must still connect to the checked number.
- **The other direction:** a normal, safe site **must still work**. Otherwise a guard that blocks *everything* would pass every "blocked" test and be useless, the same smoke detector lesson as before.

Every protection gets written up in `SECURITY.md`: the attack it stops, and the test that proves it.

---

## Hands-on (1 minute)

On your phone's browser, type **`127.0.0.1`** in the address bar and press go.
It fails, because `127.0.0.1` means "**this device**", and your phone isn't running a website. On our server, `127.0.0.1` *would* reach something private. That's exactly what we block.
