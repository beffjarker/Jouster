# Jouster

Jouster is the source code for [jouster.org](https://jouster.org), a personal portfolio site with interactive
experiments, games and pages about music, history and more. It is an [Nx](https://nx.dev) monorepo with an Angular
front end, a Node.js backend, shared libraries and AWS hosting.

## What this repository is (and isn't)

**Jouster is the public code for the jouster.org website**: the Angular site, its Node.js backend, Jouster Quest
and other games/apps played on the site, and the CI/AWS setup that hosts them.

It is **not** the home for the owner's Caspian voice assistant, its control page, automation tooling, or
anything about the home network. Those live in separate private repositories. See
[Is this the right repository?](CONTRIBUTING.md#is-this-the-right-repository) before opening a PR.

## What's on the site

Routes are defined in `apps/jouster-ui/src/app/app.routes.ts`. They include:

- **Interactive Playground** and **Flash Experiments**: canvas animation experiments (the default page)
- **Jouster Quest**: a browser game built on the `libs/game` libraries
- **Fibonacci**: math visualizations
- **Timeline**: the Life Map, an interactive Leaflet map with filters
- **Music** and **Listening History**
- **Highlights**, **About** and **Contact**
- **Emails** and **Conversation History**, which use the backend API

## Repository layout

```
apps/
  jouster-ui/        Angular front end (the main site)
  jouster-ui-e2e/    Cypress end-to-end tests for jouster-ui
  auth-mfe/          Authentication micro front end
  backend/           Node.js API (runs locally, and on AWS Lambda in production)
libs/
  game/engine/       Shared game engine
  game/quest/        Jouster Quest
  shared/services/   Shared Angular services
  shared/ui/         Shared UI components
aws/scripts/         AWS setup and legacy manual deployment scripts
scripts/             Build, validation and backend bootstrap scripts
terraform/           Infrastructure as code
docs/                Project, CI/CD and other documentation
```

Apps and libraries have their own `README.md` with more detail.

## Getting started

### Prerequisites

- Node.js 20 (see `.nvmrc`) and npm 10 or later
- Docker, for the local DynamoDB used by the full stack
- AWS CLI, only if you deploy manually

### Front end only

```bash
git clone https://github.com/beffjarker/Jouster.git
cd Jouster
npm install
npm start        # http://localhost:4200
```

### Full stack

```bash
npm run start:full
```

This starts DynamoDB Local in Docker, the backend API on port 3000 and the front end on port 4200. See
[STARTUP-GUIDE.md](STARTUP-GUIDE.md) for more detail. Copy `.env.example` to `.env` for local settings; never
commit real secrets.

## Common scripts

| Command | What it does |
| --- | --- |
| `npm start` | Serve the front end in development mode |
| `npm run start:full` | Start database, backend and front end together |
| `npm run build` | Build the front end (`build:qa` and `build:prod` for other configurations) |
| `npm test` | Run Jest unit tests (for example `npx nx test jouster-ui`) |
| `npm run test:e2e` | Run Cypress end-to-end tests (`test:e2e:headless` for CI-style runs) |
| `npm run lint` / `npm run lint:fix` | Lint, optionally fixing issues |
| `npm run db:start` / `db:stop` / `db:status` | Manage DynamoDB Local |
| `npm run backend:start` | Start only the backend API |
| `npm run troubleshoot` | Check ports and backend health |
| `npm run security:full` | Run `npm audit` and the repository security checks |
| `npm run env:validate` | Validate environment configuration |

See `package.json` for the full list.

## Deployment

The repository is trunk-based (`main` only). The front end is built once on merge to `main` and the same artifact
is promoted through a blue/green flow (see [Release Process](docs/Project/RELEASE-PROCESS.md)):

| Environment | URL | How it deploys |
| ----------- | --- | -------------- |
| QA | http://qa.jouster.org | Automatically on push to `main` |
| GREEN (staging) | https://stg.jouster.org | Automatically after QA passes |
| BLUE (production) | https://jouster.org | Automatically after staging passes; snapshots production first |

Each run archives its own immutable build, so concurrent or manual QA updates cannot change the artifact being
released. Environment protection rules still apply: a required reviewer pauses automatic promotion until approved.
The same pipeline deploys the production backend (an AWS Lambda behind `https://api.jouster.org/api`), which must
succeed before the front end is promoted to production. See
[backend bootstrap](scripts/backend-bootstrap/README.md) for its AWS/OIDC, certificate, DNS and state
prerequisites.

Manual promotion, dry runs and rollback are available with the [GitHub CLI](https://cli.github.com/):

```bash
# Preview the production change without modifying anything
gh workflow run promote-frontend-production.yml -f confirm=promote -f dry_run=true

# Promote staging to production
gh workflow run promote-frontend-production.yml -f confirm=promote

# Roll back to the latest snapshot (or add -f snapshot=<id>)
gh workflow run rollback-frontend-production.yml -f confirm=rollback

# Watch the run
gh run watch
```

See [GitHub Actions Structure](docs/CICD/GITHUB-ACTIONS-STRUCTURE.md) for the full workflow inventory and runbook.
Legacy manual deployment scripts remain in `aws/scripts/` for reference; prefer the workflows above.

## Troubleshooting

- **Dependencies or build errors:** run `npm ci`, then `npm run build`.
- **Backend not responding:** run `npm run db:status` to check the DynamoDB container, then
  `npm run troubleshoot` to check ports and the `http://localhost:3000/health` endpoint.
- **AWS access:** run `aws configure list` to confirm which credentials are in use.

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md) for the branch workflow, coding standards and
[Conventional Commits](https://www.conventionalcommits.org/) message format. Report security issues as described in
[SECURITY.md](SECURITY.md). Bugs and feature requests go in
[GitHub Issues](https://github.com/beffjarker/Jouster/issues). Notable changes are recorded in
[CHANGELOG.md](CHANGELOG.md), and more guides are in [docs/](docs/README.md).

## License

MIT. See [LICENSE](LICENSE).
