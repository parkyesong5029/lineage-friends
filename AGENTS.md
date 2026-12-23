# Lineage Friends

- Work on a feature branch based on current main. Open a pull request with a Korean summary, test results, data impact and rollback steps. Stop before merging. The owner reviews and merges in GitHub.
- Production app is spark/src with public assets and content built by spark/tools/build.mjs. The root server is legacy. Use the two lockfiles with Node 24 and Java 25 or later. See README.md.
- Preserve user saves, Google UID ownership, multiplayer isolation and existing public links. Use demo-friends-spark emulators for tests. Never download real player data.
- Never deploy from the coding environment. Never add credentials, paid services, or change IAM, workflows, security rules, the catalog or ci/backend.sha256 as part of a routine client change. Flag required backend migrations separately for explicit review.
- Use only authorized source assets. Do not upload .work, artifacts, logs or secrets.
