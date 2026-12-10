# Skills (playbooks)

Step-by-step recipes for common work in this repo. Written for both developers and AI coding agents: follow the steps in order and run the checks at the end.

| Skill | Use when |
| --- | --- |
| [add-domain-rule.md](add-domain-rule.md) | Adding or changing a business rule (fare, fee, queue, tier, credit) |
| [add-mobile-screen.md](add-mobile-screen.md) | Adding a screen for tourist, driver or guide |
| [add-web-console-page.md](add-web-console-page.md) | Adding a page for resort, dispatcher, admin, LGU or accountant |
| [change-tenant-settings.md](change-tenant-settings.md) | A TODA/LGU decision changes fares, fees or queue rules |
| [write-acceptance-tests.md](write-acceptance-tests.md) | Turning a roadmap task's ACs into tests |
| [security-review.md](security-review.md) | Reviewing a change that touches auth, roles, money, documents or location |
| [kadao-audit](../../.claude/skills/kadao-audit/SKILL.md) | Finding, proving and fixing bugs across the system, before a release or every few weeks. In Claude Code: `/kadao-audit`, or `/kadao-audit payouts` for one area |
| [add-dependency.md](add-dependency.md) | Adding an npm package to any workspace |

To use these as Claude Code skills, copy a file into `.claude/skills/<name>/SKILL.md` with `name` and `description` frontmatter.
