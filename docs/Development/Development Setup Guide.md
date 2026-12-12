# Development Setup Guide

> **Complete guide for setting up the Jouster development environment**

## 📋 Development Documents

### Setup & Configuration
- [[WSL2-INSTALLATION]] - Windows Subsystem for Linux setup
- [[LINTING_BEST_PRACTICES]] - Code quality and linting standards

### Testing & Quality Assurance  
- [[SPECTATOR_TESTING_GUIDE]] - Angular testing with @ngneat/spectator
- [[CSS_FLEXBOX_GUIDE]] - Flexbox implementation guide
- [[FLEXBOX_IMPLEMENTATION_SUMMARY]] - Layout system summary
- [[Testing-Best-Practices]] - Jest and Angular testing best practices

## 🏗️ Technology Stack & Sources

### Core Development Stack
- **[Angular 20.3.0](https://angular.dev/)** - Primary framework
  - **Best Practice Source**: [Angular Style Guide](https://angular.dev/style-guide)
  - **Architecture Guide**: [Angular Architecture Overview](https://angular.dev/guide/architecture)
- **[TypeScript 5.9.2](https://www.typescriptlang.org/)** - Type-safe JavaScript
  - **Configuration Reference**: [TSConfig Reference](https://www.typescriptlang.org/tsconfig)
  - **Best Practices**: [TypeScript Best Practices](https://typescript-eslint.io/rules/)

### Build System & Tooling
- **[Nx 21.6.3](https://nx.dev/)** - Monorepo build system
  - **Configuration Guide**: [Nx Configuration](https://nx.dev/reference/project-configuration)
  - **Best Practices**: [Nx Best Practices](https://nx.dev/concepts/more-concepts/nx-and-angular)
- **[Vite](https://vitejs.dev/)** - Fast build tool (via Angular build)
  - **Documentation**: [Vite Guide](https://vitejs.dev/guide/)

### Testing Framework Stack
- **[Jest 29.7.0](https://jestjs.io/)** - JavaScript testing framework
  - **Configuration**: [Jest Configuration Options](https://jestjs.io/docs/configuration)
  - **Best Practices**: [Jest Best Practices](https://github.com/goldbergyoni/javascript-testing-best-practices)
- **[@ngneat/spectator 21.0.1](https://github.com/ngneat/spectator)** - Angular testing utilities
  - **API Reference**: [Spectator API](https://github.com/ngneat/spectator#api)
  - **Testing Patterns**: [Angular Testing Patterns](https://angular.dev/guide/testing-components-scenarios)
- **[Cypress 14.2.1](https://www.cypress.io/)** - End-to-end testing
  - **Best Practices**: [Cypress Best Practices](https://docs.cypress.io/guides/references/best-practices)

### Code Quality Tools
- **[ESLint 9.8.0](https://eslint.org/)** with **[Angular ESLint](https://github.com/angular-eslint/angular-eslint)**
  - **Configuration**: [ESLint Configuration](https://eslint.org/docs/latest/use/configure/)
  - **Angular Rules**: [Angular ESLint Rules](https://github.com/angular-eslint/angular-eslint#rules)
- **[Prettier 2.6.2](https://prettier.io/)** - Code formatting
  - **Configuration**: [Prettier Configuration](https://prettier.io/docs/en/configuration.html)
  - **Integration**: [ESLint + Prettier Setup](https://prettier.io/docs/en/integrating-with-linters.html)

## 🚀 Quick Start

1. **Prerequisites**: Node.js 18+, Angular CLI, Java (for FFDec tools)
2. **Installation**: `npm install`
3. **Development**: `npm start` 
4. **Backend**: `cd backend && npm start`

## 🚢 Deploying (GitHub Actions)

Deployments are not run locally. Merging triggers them, and releases are promoted with GitHub Actions:

- Push or merge to `main`: deploys to **QA** (http://qa.jouster.org) automatically, with no approval
- **Promote Frontend: QA → Staging**: copies the QA build to **GREEN / staging** (https://stg.jouster.org). Manual, no approval. The deployed commit is in `/build-info.json`.
- **Release: Staging → Production**: ships the staged commit to the production backend, then copies the staged frontend to **BLUE / production** (https://jouster.org). Manual, with one approval.
- **Rollback Frontend Production**: restores a previous production snapshot

Optional local tooling for triggering and monitoring workflows:

1. Install the [GitHub CLI](https://cli.github.com/) and run `gh auth login`
2. Promote QA to staging: `gh workflow run promote-frontend-staging.yml -f confirm=promote`
3. Preview the production release: `gh workflow run release-production.yml -f confirm=release -f dry_run=true`
4. Then release: `gh workflow run release-production.yml -f confirm=release`
5. Roll back if needed: `gh workflow run rollback-frontend-production.yml -f confirm=rollback`
   (add `-f snapshot=<id>` to choose a specific snapshot)
6. Follow progress with `gh run watch`, then approve the `production` deployment in the Actions tab

Full details: [GitHub Actions Structure](../CICD/GITHUB-ACTIONS-STRUCTURE.md)

## 🔗 Related Documentation

- [[System Architecture Overview]] - Technical architecture
- [[CSS Flexbox Guide]] - Layout implementation details
- [[Testing Documentation]] - Complete testing guide

---
*Development documentation maintained in [[03-Development-Guide]] folder*
