#!/bin/bash
# Keeps the overnight build sessions working until 07:00 PST on 30 Nov 2026.
# Only acts on branches named claude/overnight-*; does nothing after the deadline.
branch=$(git -C "${CLAUDE_PROJECT_DIR:-.}" rev-parse --abbrev-ref HEAD 2>/dev/null)
case "$branch" in claude/overnight-*) ;; *) exit 0 ;; esac
now=$(date -u +%s)
deadline=$(date -u -d '2026-11-30T15:00:00Z' +%s)
[ "$now" -ge "$deadline" ] && exit 0
pst=$(TZ=America/Los_Angeles date '+%H:%M')
printf '{"decision":"block","reason":"It is %s PST and the overnight build runs until 07:00 PST. Do not stop or wait: start the next improvement cycle from docs/overnight/BRIEF.md (hand-over work begins at 06:30 PST)."}\n' "$pst"
