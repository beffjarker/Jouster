# Jouster Release Process

**Status**: Active

Jouster uses **trunk-based development** with **build once, promote many** deployments.

- `main` is the only long-lived branch. There is no `develop` or `release/*` branch.
- The latest merge to `main` is built once and deployed to QA; superseded builds are cancelled.
- Merging a PR deploys to **QA only**, with no approval.
- Staging is a manual, approval-free promotion of the exact QA build.
- Production is one approved release that ships the staged commit to the backend (canary) and the frontend
  (blue/green), in that order.

This replaces the earlier Git Flow process, which had `develop`, release branches, and merging `main` back to `develop`.

---

## Environments

| Environment | URL | Source | Deployed by |
|-------------|-----|--------|-------------|
| Preview | `http://jouster-preview-prXX.s3-website-us-west-2.amazonaws.com` | PR branch | `build-preview-artifact.yml` (PR opened/updated) |
| QA | https://qa.jouster.org | `main`, built here | `qa-deploy.yml` (push to `main`) |
| Staging (GREEN) | https://stg.jouster.org | same archived QA build | **Promote Frontend: QA → Staging** (manual, no approval) |
| Production (BLUE) | https://jouster.org + https://api.jouster.org | same archived build verified on staging | **Release: Staging → Production** (manual, one approval) |

Every environment serves `/build-info.json` with the commit it is running. QA's and staging's also name the archived
build (`archive`) that the next promotion copies.

```
feature branch ──PR──▶ main ──build──▶ QA ──promote──▶ Staging ──release (approval)──▶ Production
                 (preview)    automatic (qa.jouster.org)  manual (stg.jouster.org)   backend canary, then
                                                                                     frontend (jouster.org)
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
newer ready jobs. Each push-triggered deployment checks current `main` before starting. A superseded job ends
green with a "Superseded" notice and its live steps skipped, without touching that environment. Real guard errors
(unreadable `main`, wrong ref) still fail. Backend nonprod runs on every main push so an unrelated newer merge cannot
strand a superseded backend change.

1. **QA (automatic, no approval).** After a merge, `qa-deploy.yml` builds `main` and tests release safeguards.
   - It archives the exact build under `s3://jouster-org-releases/builds/<sha>-<run>-<attempt>/` (bucket
     overridable), then deploys it to https://qa.jouster.org.
   - It deploys nothing else. QA's `build-info.json` records the archive location.
2. **Staging (manual, no approval).** Run **Promote Frontend: QA → Staging** from `main` with `confirm=promote`
   (`dry_run=true` previews it).
   - It copies the archived build that QA is serving to stg.jouster.org. It falls back to the QA bucket for
     builds that predate archive tracking.
   - The staging cache is invalidated.
   - The workflow checks that staging's `build-info.json` matches the QA commit.
3. **Verify staging.** Test https://stg.jouster.org. A newer merge only changes QA; staging keeps its build until
   it is promoted again.
4. **Production (manual, one approval).** Run **Release: Staging → Production** from `main` with `confirm=release`.
   Use `dry_run=true` to see the plan without the approval or a deployment.
   - **Plan:** it pins the commit and archived build that staging serves, shows the current production frontend and
     backend commits, and refuses to release a staged commit older than production. Use rollback for that.
   - **Approve:** the `production` environment reviewer approves once.
   - **Backend:** `deploy-backend-prod.yml` builds, tests and canaries that exact commit on api.jouster.org.
   - **Frontend:** if the backend passes, **Promote Frontend: Staging → Production** snapshots production,
     publishes the same archived build to jouster.org, and checks it over HTTPS. A failed backend canary stops the
     release before the frontend changes.
5. **Roll back if needed.** Run **Rollback Frontend Production**. It restores a snapshot. Failed backend canaries roll
   back automatically.

The backend follows the same trunk:

- `deploy-backend-nonprod.yml` deploys on push to `main`.
- `deploy-backend-prod.yml` runs only inside the approved release, so it cannot be dispatched on its own. To
  redeploy the backend alone, re-run the release: re-syncing an unchanged frontend build has no effect.
  Production backend deployments queue without cancelling a running canary. Configure `AWS_BACKEND_DEPLOY_ROLE_ARN`, `PROD_ACM_CERT_ARN`,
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

**Promote Frontend: Staging → Production** can still be run on its own as a frontend-only retry. It needs the same
`production` approval and uses the current staging bucket unless a source URI and expected SHA are passed.
Production releases queue without cancelling an active release. Archived builds are separate from the ten rollback snapshots and need their own S3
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
2. Merge it. QA deploys automatically.
3. Promote QA → staging, verify, then run **Release: Staging → Production**.

If `main` has changes that must not ship yet:

1. Branch from the commit in production (production's `build-info.json` shows the sha).
2. Fix the bug and open a PR to `main`.
3. Run **Rebuild Frontend: Staging (fallback)** (`staging-deploy.yml`) on the hotfix branch.
4. Verify on staging, then run **Release: Staging → Production**. The plan warns that the commit is not on `main`.
5. Merge the hotfix PR into `main` so it is not lost.

---

## Rules

### Do ✅

- Branch from `main` and open PRs against `main`
- Let QA deploy on merge; promote to staging and release to production deliberately
- Release production through **Release: Staging → Production** so the backend and frontend ship the same commit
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
