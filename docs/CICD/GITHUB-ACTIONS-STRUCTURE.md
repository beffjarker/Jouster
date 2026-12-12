# GitHub Actions Structure

Inventory of the workflows in `.github/workflows/` and the runbook for promoting the frontend
from QA through staging (GREEN) to production (BLUE).

The repository is trunk-based: `main` is the only long-lived branch, and feature branches merge into it.
The frontend is built **once**, when a change merges to `main`, and deployed to QA automatically without approval.
Staging and production are deliberate promotions that copy the same immutable archived build. They never rebuild:

- **Promote Frontend: QA → Staging** is manual and needs no approval.
- **Release: Staging → Production** is manual and needs one approval. It ships the staged commit to the backend
  (Lambda canary) and then the frontend (S3/CloudFront blue/green).

A newer QA deployment cannot change staging or an in-flight release.

## Environments

| Environment | URL | Source | Deployed by |
| ----------- | --- | ------ | ----------- |
| QA | https://qa.jouster.org | `main` (built here) | `qa-deploy.yml` (push to `main`, no approval) |
| GREEN / staging | https://stg.jouster.org | archived QA build | `promote-frontend-staging.yml` (manual, no approval) |
| BLUE / production | https://jouster.org + https://api.jouster.org | archived build verified on staging | `release-production.yml` (manual, one approval) |

| GitHub environment | Protection | Used by |
| ------------------ | ---------- | ------- |
| `qa`, `staging` | none | QA deploy, staging promotion |
| `production` | required reviewer | the release's `approve` job; standalone production frontend promote/rollback |
| `backend-prod` | `main` only | production backend deploy (its OIDC role trusts only this environment) |
| `production-frontend` | none (created on first use) | the frontend job inside an already-approved release |

## Recommended pinned workflows

Pinning is only available in the GitHub UI. In **Actions**, select the workflow and choose
**…** → **Pin workflow**.

1. **Promote Frontend: QA → Staging** (`promote-frontend-staging.yml`)
2. **Release: Staging → Production** (`release-production.yml`)
3. **Rollback Frontend Production** (`rollback-frontend-production.yml`)

## Workflow inventory

| Workflow | Trigger | Purpose |
| -------- | ------- | ------- |
| `promote-frontend-staging.yml` | manual | Copy the archived build QA is serving to staging (sync → invalidate → verify `build-info.json`) |
| `release-production.yml` | manual | Pin the staged commit → one approval → backend canary → frontend promotion |
| `promote-frontend-production.yml` | reusable (release), manual | Copy the tested artifact to production (snapshot → publish → invalidate → verify) |
| `rollback-frontend-production.yml` | manual | Restore a production snapshot |
| `staging-deploy.yml` | manual | Fallback only: rebuild GREEN from a ref (e.g. a hotfix); writes `build-info.json` |
| `qa-deploy.yml` | push `main`, manual | Test, build, archive and deploy QA only |
| `ci.yml` | push `main` | Lint, test, build |
| `build-preview-artifact.yml` | pull request | Build the PR preview artifact |
| `pull-request-delete-preview.yml` | PR closed | Remove PR preview resources |
| `branch-delete-cleanup.yml` | branch deleted | Remove branch preview resources |
| `scheduled-cleanup.yml` | weekly, manual | Remove orphaned preview resources |
| `codeql-monorepo.yml` | push, pull request | CodeQL scanning |
| `dependency-review.yml` | pull request, merge group | Dependency vulnerability review |
| `deploy-backend-nonprod.yml` | push `main`, manual | Backend Lambda blue/green (nonprod) |
| `deploy-backend-prod.yml` | reusable (release only) | Backend Lambda preflight and CodeDeploy canary for the released commit |

## Frontend promotion (QA → GREEN)

Every merge/push to `main` runs QA only. QA archives the build to
`s3://jouster-org-releases/builds/<sha>-<run>-<attempt>` before deploying it, and its `build-info.json` records that
`archive` location. The QA credentials need write access to this archive prefix. The staging and production roles need
read access to it in addition to their existing permissions. The archive bucket is created privately if absent.
Configure an S3 lifecycle policy on `builds/` for retention (rollback snapshots use the separate `frontend/` prefix).

To promote:

1. Confirm qa.jouster.org is good. `https://qa.jouster.org/build-info.json` shows the deployed commit.
2. Run **Promote Frontend: QA → Staging** from `main` with `confirm` = `promote` (try `dry_run` = `true` first).
3. The workflow copies the archived build named in QA's `build-info.json` (or the QA bucket, for older builds) to
   `s3://stg.jouster.org`. It then invalidates the staging CloudFront distribution and checks that
   `https://stg.jouster.org/build-info.json` reports the QA commit.

It runs in the `staging` GitHub environment as `GitHubActionsPreviewRole`, which needs read access to
`qa.jouster.org` and the `builds/` archive prefix, write access to `stg.jouster.org`, and
`cloudfront:ListDistributions` / `CreateInvalidation` / `GetInvalidation` on the staging distribution
(see `aws/policies/github-actions-preview-policy.json`).

## Production release (GREEN → BLUE)

Production is the S3 bucket behind the default origin of the CloudFront distribution aliased to
`jouster.org`, plus the backend Lambda behind `api.jouster.org`. The bucket is discovered at runtime by
`.github/scripts/frontend-release.sh resolve`. A release copies the exact staging build; it does not rebuild.

### Release

1. Confirm stg.jouster.org is good. `https://stg.jouster.org/build-info.json` shows the deployed commit.
2. Run **Release: Staging → Production** from `main` with `confirm` = `release`.
   Run with `dry_run` = `true` first to see the plan without requesting approval or deploying.
3. **Plan** pins the commit and archived build that staging serves (read from S3, not the CDN). The summary shows the
   production frontend and backend commits it replaces. It fails if the staged commit is older than production;
   use rollback instead. It warns if the commit is not on `main`, for example a hotfix.
4. **Approve**: the `production` environment reviewer approves once.
5. **Backend**: `deploy-backend-prod.yml` builds and tests that commit, preflights the new Lambda version, then
   shifts `live` through the CodeDeploy canary. A failed canary rolls back and stops the release.
6. **Frontend**: `promote-frontend-production.yml` runs in `production-frontend` (already approved) and:
   1. snapshots current production to `s3://jouster-org-releases/frontend/<timestamp>-pre-promote-<sha>/`
   2. publishes the staging build. `*.html` and `build-info.json` get `Cache-Control: no-cache, no-store,
      must-revalidate` so browsers always fetch the latest app shell.
   3. clears the CloudFront cache (`/*` invalidation) and waits for it to finish
   4. checks that `https://jouster.org/index.html` matches the staged copy

**Promote Frontend: Staging → Production** can also be run alone as a frontend-only retry
(`confirm` = `promote`, optional `dry_run`). It runs in `production`, so it needs the same approval.

### Roll back

Run **Rollback Frontend Production** with `confirm` = `rollback`. Leave `snapshot` blank to restore
the most recent snapshot, or enter a snapshot ID from a previous job summary. The rollback
snapshots the current state first, so it can itself be undone. The 10 newest snapshots are kept.

### Configuration

| Name | Kind | Required | Notes |
| ---- | ---- | -------- | ----- |
| `AWS_PROD_FRONTEND_ROLE_ARN` | secret | no | OIDC role to assume. Falls back to `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` |
| `PROD_FRONTEND_BUCKET` | variable | no | Override the auto-discovered production bucket |
| `PROD_CLOUDFRONT_DISTRIBUTION_ID` | variable | no | Override the auto-discovered distribution |
| `FRONTEND_RELEASES_BUCKET` | variable | no | Snapshot bucket (default `jouster-org-releases`) |

The production frontend promotion and rollback run in the `production` GitHub environment (required reviewer) when
run alone. Inside a release, the single approval is the `approve` job, and the frontend job uses `production-frontend`
so the reviewer is not asked twice. Optionally restrict `production-frontend` to the `main` branch in repository
settings.

IAM permissions needed by the credentials:

- `s3:ListBucket` and `s3:GetObject` on `stg.jouster.org`
- `s3:ListBucket`, `s3:GetObject`, `s3:PutObject`, and `s3:DeleteObject` on the production bucket and on `jouster-org-releases`
- `s3:CreateBucket` and `s3:PutBucketPublicAccessBlock` on `jouster-org-releases`, needed only on the first run when the bucket is created
- `cloudfront:ListDistributions`, `cloudfront:GetDistributionConfig`, `cloudfront:CreateInvalidation`, and `cloudfront:GetInvalidation`
