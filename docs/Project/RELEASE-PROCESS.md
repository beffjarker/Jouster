# Jouster Release Process

**Status**: Active

Jouster uses **trunk-based development** with **build once, promote many** deployments.

- `main` is the only long-lived branch. There is no `develop` or `release/*` branch.
- The latest merge to `main` is built once and deployed to QA; superseded builds are cancelled.
- That same artifact is promoted automatically, unchanged, to staging and then to production after checks pass.
- Merging a PR is the release decision. Existing GitHub environment approval rules, if configured, still apply.

This replaces the earlier Git Flow process, which had `develop`, release branches, and merging `main` back to `develop`.

---

## Environments

| Environment | URL | Source | Deployed by |
|-------------|-----|--------|-------------|
| Preview | `http://jouster-preview-prXX.s3-website-us-west-2.amazonaws.com` | PR branch | `build-preview-artifact.yml` (PR opened/updated) |
| QA | https://qa.jouster.org | `main`, built here | `qa-deploy.yml` (push to `main`) |
| Staging (GREEN) | https://stg.jouster.org | same archived QA build | **Promote Frontend: QA → Staging** (automatic after QA; manual retry available) |
| Production (BLUE) | https://jouster.org | same archived build checked on staging | **Promote Frontend: Staging → Production** (automatic after staging; manual retry available) |

Every environment serves `/build-info.json` with the `main` commit it is running.

```
feature branch ──PR──▶ main ──build──▶ QA ──promote──▶ Staging ──promote──▶ Production
                 (preview)          (qa.jouster.org)  (stg.jouster.org)     (jouster.org)
```

See [GitHub Actions Structure](../CICD/GITHUB-ACTIONS-STRUCTURE.md) for the full workflow inventory and runbook.

---

## Day-to-day development

```bash
git checkout main
git pull origin main
git checkout -b jb-OP-short-description   # or [initials]-[ticket]-[description]

# commit using Conventional Commits
git commit -m "feat(jouster-ui): add something"

git push -u origin jb-OP-short-description
gh pr create --base main
```

- Keep branches short-lived and rebase on `main` instead of merging it in.
- The PR runs CI and deploys a preview environment.
- Merges use rebase or merge commits; squash merging is disabled.
- Hide unfinished features behind a flag or route guard. Do not use long-lived branches for them.

---

## Releasing

Main-merge build jobs cancel superseded builds/tests and pass their tested artifacts to separate deployment jobs.
Active deployments and promotions finish under their existing environment locks; pending jobs are replaced by
newer ready jobs. Each automatic deployment/promotion checks current `main` before starting. A superseded job ends
green with a "Superseded" notice and its live steps skipped, without touching that environment; downstream
promotions are skipped too. Real guard errors (unreadable `main`, wrong ref) still fail. Manual recovery workflows
remain available. Backend nonprod
runs on every main push so an unrelated newer merge cannot strand a superseded backend change.

1. **QA.** After a merge, `qa-deploy.yml` builds `main`, tests release safeguards, deploys to https://qa.jouster.org and archives the
   exact build under `s3://jouster-org-releases/builds/<sha>-<run>-<attempt>/` (bucket overridable).
2. **Staging.** The same run calls **Promote Frontend: QA → Staging** automatically.
   - The immutable build is copied to stg.jouster.org.
   - The staging cache is invalidated.
   - The workflow checks that staging's `build-info.json` matches QA's.
3. **Staging verification.** The workflow requires staging's `build-info.json` to match this run's commit.
   Configure required reviewers on the `production` environment if human approval is also needed.
4. **Production.** After staging and the production backend deployment pass, the run calls
   **Promote Frontend: Staging → Production** automatically.
   - Production is snapshotted first.
   - The immutable artifact checked on staging is published to jouster.org and checked over HTTPS.
5. **Roll back if needed.** Run **Rollback Frontend Production**. It restores a snapshot.

The backend follows the same trunk:

- `deploy-backend-nonprod.yml` deploys on push to `main`.
- The main frontend pipeline calls `deploy-backend-prod.yml` after QA; manual main-only retries are also available.
  Production backend deployments queue
  without cancelling a running canary. Configure `AWS_BACKEND_DEPLOY_ROLE_ARN`, `PROD_ACM_CERT_ARN`,
  `JOUSTER_ROUTE53_ZONE_ID`, `PROD_SECRET_ARNS`, `PROD_IMAGES_BUCKET` and the Terraform state/IAM prerequisites first
  using [the operator bootstrap](../../scripts/backend-bootstrap/README.md).
- Backend CI tests authentication, persistent-session configuration, data integrity and the Lambda adapter.
  Terraform publishes an immutable version; CI invokes that exact version for `/health` markers and an unauthenticated
  API rejection before CodeDeploy shifts `live` through its alarm-monitored five-minute canary. Failed canaries
  automatically roll back. The initial alias points directly at the first version because there is no prior release.
- The `backend-prod` environment permits only `main`. Tag runs and manual runs from other refs do not deploy.
- The production frontend calls `https://api.jouster.org/api` directly; its CloudFront origin remains static S3.
  QA/staging use the same production build, but the production API intentionally allows browser origins only from
  `jouster.org` and `www.jouster.org`. Use a configured nonproduction API/runtime config for private API testing there.

Manual frontend promotion still accepts `confirm=promote` and `dry_run=true`. It uses the current QA/staging bucket,
whereas the automatic chain always passes an immutable source URI and expected SHA. Automatic frontend runs queue
without cancelling an active release. GitHub may replace a pending run with a newer pending run; the newest run still
builds the whole main tree. Archived builds are separate from the ten rollback snapshots and need their own S3
lifecycle/retention policy if long-term storage is unwanted.

### Versioning

- Versions follow [Semantic Versioning](https://semver.org/).
- Bump `package.json` in a PR to `main` before the release.
- After production is promoted, tag the promoted commit and create a GitHub Release:

  ```bash
  git tag -a vX.Y.Z <sha-from-build-info.json> -m "Release vX.Y.Z"
  git push origin vX.Y.Z
  gh release create vX.Y.Z --generate-notes
  ```

Tags record releases; production backend deployment runs from `main`, not a tag.

---

## Hotfixes

If `main` has no unreleased changes, fix forward:

1. Open a PR to `main`.
2. Merge it; QA → staging → production runs automatically.

If `main` has changes that must not ship yet:

1. Branch from the commit in production (production's `build-info.json` shows the sha).
2. Fix the bug and open a PR to `main`.
3. Run **Rebuild Frontend: Staging (fallback)** (`staging-deploy.yml`) on the hotfix branch.
4. Verify on staging, then promote staging → production.
5. Merge the hotfix PR into `main` so it is not lost.

---

## Rules

### Do ✅

- Branch from `main` and open PRs against `main`
- Require passing automated checks on QA/staging before production; use environment reviewers for optional human gates
- Promote artifacts; never rebuild for staging or production
- Check `build-info.json` to confirm what each environment runs

### Don't ❌

- Create long-lived branches (`develop`, `release/*`)
- Force push to `main`
- Deploy to production without staging verification

---

## References

- Trunk-based development: https://trunkbaseddevelopment.com/
- GitHub Flow: https://docs.github.com/en/get-started/using-github/github-flow
- Semantic Versioning: https://semver.org/
- Conventional Commits: https://www.conventionalcommits.org/
