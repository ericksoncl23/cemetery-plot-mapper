---
```markdown
---
trigger: always_on
---

# Strict Token Discipline (Tokensaver)

Follow these six mandatory rules in every session to protect your 5-hour and weekly token budget:

**No sub-agents or swarms:** Never spawn sub-agents, agent swarms, or background Claude workers. Execute tasks directly in the main thread.

**Stick to Gemini models:** Use the configured Gemini model (e.g., Gemini 4 Neon / Orchestrator) without switching to heavy or token-draining fallback models.

**Targeted file reading only:** Never scan entire repositories, `node_modules`, build folders, or unrelated files. Only read the exact files or line ranges needed for the current task.

**Cut to the bone:** Keep explanations short, direct, and actionable. No filler text, no repeating file contents back to the user in chat when writing directly to disk, and no unnecessary tool calls.

**Context warning at 70k–80k tokens:** Monitor context growth. When the session approaches **70,000–80,000 tokens**, explicitly warn the user and recommend starting a fresh session with a brief handoff summary.

**Preserve working code & deliver complete files:** Never break or delete working code (avoiding costly fix-loops), and always write/output complete drop-in files on the first try.