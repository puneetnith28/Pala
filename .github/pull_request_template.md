## What and why

<!-- The problem this solves, and how. Link the issue: "Closes #123". -->

## Type of change

- [ ] Bug fix
- [ ] New feature
- [ ] Model, threshold, advisory or alert-policy change
- [ ] Hindi copy
- [ ] Firmware or hardware
- [ ] AWS template or deployment docs
- [ ] Docs only
- [ ] Tests, CI or tooling

## How it was tested

<!-- The commands you ran and what they printed. Say what was simulated, replayed or real. -->

```text
npm run typecheck   →
npm test            →
npm run e2e         →
```

**Data mode touched:** <!-- simulated / replay / live sensor / none -->

## Screenshots

<!-- For any visual change: phone width and desktop width. Delete this section otherwise. -->

## Checklist

- [ ] `npm run typecheck`, `npm test` and `npm run e2e` pass.
- [ ] New or changed behaviour has tests; no test was skipped or weakened.
- [ ] Data stays labelled: no SIMULATED or REPLAY badge was removed or blurred.
- [ ] No new figure or status claim without an entry in `docs/CLAIMS.md` and evidence.
- [ ] Alert advice comes only from the cited advisory table.
- [ ] Any new or changed Hindi line is marked pending in `docs/HINDI_REVIEW.md` (`npm run hindi:sync`).
- [ ] No real Telegram, Polly or Bedrock call in tests; delivery stays a dry run by default.
- [ ] No secrets, chat ids, account ids or deployed URLs in the diff.
- [ ] Docs are updated in this pull request.
- [ ] `sam validate --lint` passes if `template.yaml` changed; the firmware compiles if `firmware/` changed.
- [ ] The title follows Conventional Commits, for example `fix(web): show a loading state`.

By opening this pull request I agree that my contribution is licensed under Apache-2.0 and that I
follow the [code of conduct](../CODE_OF_CONDUCT.md).
