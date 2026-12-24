# Lineage Friends

## Standard changes and authorized release

- Fetch current `main` from `parkyesong5029/lineage-friends` and work on a feature branch based on it. Run the relevant tests and open a pull request with a Korean summary, test results, data impact and rollback steps.
- By default, stop before merging. If the requesting user explicitly asks for deployment (e.g. "업데이트 후 배포", "커밋 후 배포", or "서버 배포까지"), that request authorizes the agent to complete the PR-to-Hosting workflow below on behalf of that user's own approved GitHub account. No additional owner review is required for routine client changes when all conditions below are satisfied. Honor requests to wait or stop.
- The only approved deployment accounts are `parkyesong5029` (GitHub numeric ID `284577036`) and `a01092091075-source` (GitHub numeric ID `363417425`). Verify the actual authenticated GitHub identity (for example, `gh api user` or the connector's authenticated-account information); it must match the requesting approved account. Never use another person's credentials, impersonate them, or merge under an unapproved bot/app identity. If identity or merge permission cannot be verified, report the PR link and stop before merging.
- For an explicit deployment request: review the exact PR diff and latest main, resolve conflicts without overwriting other contributors, wait for required PR checks including Friends Hosting / check to succeed for the current head, then use GitHub's normal **Merge pull request** (`gh pr merge --merge` or equivalent authenticated API, with the expected head SHA where supported). Do not use direct main pushes, force pushes, squash/rebase merges, admin overrides or skip checks. If the head or base changes, re-check and re-run tests before merging.
- After merging, wait for the main-push Friends Hosting workflow's check and hosting jobs, then verify the published site at https://lineage-friends.firebaseapp.com/. Report the commit, Actions link, result, and any failure. Documentation-only changes use the existing Hosting dry-run; do not claim they republished game files. If checks or authentication fail, diagnose and report; do not bypass them or deploy directly from the coding environment.

## Protected scope

- Production app is spark/src with public assets and content built by spark/tools/build.mjs. The root server is legacy. Use the two lockfiles with Node 24 and Java 25 or later. See README.md.
- Preserve user saves, Google UID ownership, multiplayer isolation and existing public links. Use demo-friends-spark emulators for tests. Never download real player data.
- Never run direct production deploy commands from the coding environment: the existing GitHub Actions workflow alone performs Hosting deployment after an approved account merges. Never add credentials, paid services, or change IAM, workflows, security rules, the catalog, ci/backend.sha256, or protected deployment policy as part of a routine client change. Flag any such changes or backend migrations separately for explicit owner review and authorization.
- Use only authorized source assets. Do not upload .work, artifacts, logs or secrets.
