#!/usr/bin/env bash
# Reinstall the Claude Code skills this project's workflow uses (see PLAN.md §10, AGENTS.md).
# They install into ~/.claude (your user-level Claude setup), NOT into this repo.
# Pinned to the commits that were reviewed on 2026-12-09.
#
# What this changes on your machine:
#   - adds skill folders under ~/.claude/skills/
#   - gstack's setup adds two hooks to ~/.claude/settings.json (destructive-command guard, session cleanup)
#   - claude-seo creates a Python virtualenv under ~/.claude/skills/seo/
# Needs: git, bun (for gstack), python3 (for claude-seo).
set -euo pipefail

SKILLS="$HOME/.claude/skills"
WORK="$(mktemp -d)"
trap 'rm -rf -- "$WORK"' EXIT
mkdir -p "$SKILLS"

fetch() { # repo sha dir
  git init -q "$3"
  git -C "$3" fetch -q --depth 1 "https://github.com/$1" "$2"
  git -C "$3" checkout -q FETCH_HEAD
}

echo "→ gstack"
if [ ! -d "$SKILLS/gstack" ]; then
  fetch garrytan/gstack 9d8fe5cd4b2bc14ddcd854b09db8a15b6c3ec3e9 "$SKILLS/gstack"
  (cd "$SKILLS/gstack" && ./setup --yes --no-plan-tune-hooks)
  "$SKILLS/gstack/bin/gstack-config" set redact_prepush_hook true
fi

echo "→ addyosmani/agent-skills"
fetch addyosmani/agent-skills 57d90c8b288b6d87787e6451f24af6e095ef4488 "$WORK/addy"
for d in "$WORK"/addy/skills/*/; do
  n="$(basename "$d")"; [ -e "$SKILLS/$n" ] || cp -r "$d" "$SKILLS/$n"
done

echo "→ andrej-karpathy-skills"
fetch multica-ai/andrej-karpathy-skills 2c606141936f1eeef17fa3043a72095b4765b9c2 "$WORK/karpathy"
[ -e "$SKILLS/karpathy-guidelines" ] || cp -r "$WORK/karpathy/skills/karpathy-guidelines" "$SKILLS/"

echo "→ claude-seo v2.7.1"
if [ ! -d "$SKILLS/seo" ]; then
  fetch AgriciDaniel/claude-seo v2.7.1 "$WORK/seo"
  CLAUDE_SEO_TAG=v2.7.1 bash "$WORK/seo/install.sh"
fi

echo "Done. Restart Claude Code to load the skills."
