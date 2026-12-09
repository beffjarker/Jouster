# Jouster.org - Interactive Flash Experiments Platform

[![Deployment Status](https://img.shields.io/badge/deployment-live-brightgreen)](http://jouster-org-static.s3-website-us-east-1.amazonaws.com)
[![AWS](https://img.shields.io/badge/AWS-deployed-orange)](https://aws.amazon.com/)
[![Angular](https://img.shields.io/badge/Angular-20.3.0-red)](https://angular.io/)
[![Node.js](https://img.shields.io/badge/Node.js-18.x-green)](https://nodejs.org/)

Jouster is an interactive web platform featuring 56+ Flash experiment presets, timeline visualization, and conversation history management. Built with Angular and deployed on AWS infrastructure.

<!-- Last updated: November 2, 2025 -->

## 🧭 What this repository is (and isn't)

**Jouster is the public code for the jouster.org website**: the Angular site, its Node.js backend, Jouster Quest
and other games/apps played on the site, and the CI/AWS setup that hosts them.

It is **not** the home for the owner's Caspian voice assistant, its control page, automation tooling, or
anything about the home network. Those live in separate private repositories. See
[Is this the right repository?](CONTRIBUTING.md#is-this-the-right-repository) before opening a PR.

## 🌐 Live Application

**Production Site**: [http://jouster-org-static.s3-website-us-east-1.amazonaws.com](http://jouster-org-static.s3-website-us-east-1.amazonaws.com)

## ✨ Features

- **Flash Experiments**: 56+ interactive presets with canvas animations
- **Timeline Visualization**: Interactive maps with Leaflet integration  
- **Conversation History**: Real-time chat and conversation tracking
- **Responsive Design**: Optimized for desktop and mobile devices
- **Production Ready**: Deployed on AWS with global CDN

## 🏗️ Architecture

### Current Deployment (Production)
- **Frontend**: Angular SPA hosted on AWS S3 Static Website Hosting
- **CDN**: CloudFront distribution for global performance
- **Backend**: Node.js server with DynamoDB Local (Docker)
- **Database**: Conversation history stored in DynamoDB
- **Build Size**: 96.75 kB compressed (optimized production build)

### Future Architecture (Terraform)
- **Serverless Backend**: AWS Lambda functions
- **Database**: Native AWS DynamoDB with auto-scaling
- **API**: AWS API Gateway for RESTful endpoints
- **Monitoring**: CloudWatch logs and metrics

## 🚀 Quick Start

### Prerequisites
- Node.js 18.x or higher
- npm 9.x or higher
- AWS CLI configured with credentials
- Git

### Local Development

```bash
# Clone the repository
git clone https://github.com/beffjarker/Jouster.git
cd Jouster

# Install dependencies
npm install

# Start development server
npm start

# Access local application
# http://localhost:4200
```

### Full Stack Development

```bash
# Start complete development environment
npm run start:full

# This will start:
# - DynamoDB Local (Docker container)
# - Backend API server (Node.js)
# - Frontend development server (Angular)
```

## 📦 Deployment

### CI/CD Deployment (GitHub Actions)

The repository is trunk-based (`main` only). The frontend is built once on merge to `main` and the same
artifact is promoted through a blue/green flow (see [Release Process](docs/Project/RELEASE-PROCESS.md)):

| Environment | URL | How it deploys |
| ----------- | --- | -------------- |
| QA | http://qa.jouster.org | Automatically on push to `main` |
| GREEN (staging) | https://stg.jouster.org | Automatically after QA passes |
| BLUE (production) | https://jouster.org | Automatically after staging passes; snapshots production first |

Every PR merge (and other push) to `main` tests/builds the frontend and runs QA → staging → production. Each run archives
its own immutable build, so concurrent/manual QA updates cannot change the artifact being released. Existing environment
protection rules still apply; a required reviewer will pause automatic promotion until approved. Manual promotion,
dry runs and rollback remain available. The same main pipeline calls the production backend workflow; its tested
Lambda version must pass deployment before frontend production promotion. Production uses `https://api.jouster.org/api`.
See [backend bootstrap](scripts/backend-bootstrap/README.md) for its AWS/OIDC, certificate, DNS and state prerequisites.

To trigger a workflow from a local terminal with
the [GitHub CLI](https://cli.github.com/):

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

### Manual AWS Deployment (Legacy)

Manual deployment scripts are kept for reference; prefer the workflows above:

```bash
# Build for production
npm run build

# Deploy to AWS S3 (currently configured)
.\deploy-aws-manual.bat
```

### Future Terraform Deployment (Recommended)

For scalable infrastructure management:

```bash
# Install Terraform
choco install terraform

# Deploy full infrastructure
.\deploy-terraform.bat
```

## 🛠️ Development Scripts

```bash
# Development
npm start              # Start dev server (localhost:4200)
npm run serve:dev      # Start with specific dev configuration
npm run start:full     # Start full stack (frontend + backend + db)

# Building
npm run build          # Production build
npm run build:dev      # Development build

# Testing
npm test               # Unit tests
npm run test:e2e       # End-to-end tests
npm run test:e2e:headless  # Headless E2E tests

# Linting
npm run lint           # Run ESLint
npm run lint:fix       # Fix linting issues

# Database Management
npm run db:start       # Start DynamoDB Local
npm run db:stop        # Stop DynamoDB Local
npm run db:status      # Check database status
npm run db:init        # Initialize database tables

# Backend
npm run backend:start  # Start Node.js API server
npm run backend:debug  # Start with debugging enabled

# Deployment
npm run deploy         # Deploy to AWS (manual process)
```

## 🏗️ Project Structure

```
Jouster/
├── src/                          # Angular application source
│   ├── app/
│   │   ├── components/          # Reusable UI components
│   │   ├── pages/               # Page components
│   │   │   ├── flash-experiments/   # Flash animation experiments
│   │   │   ├── timeline/           # Timeline visualization
│   │   │   ├── conversation-history/ # Chat interface
│   │   │   └── ...
│   │   ├── services/            # Angular services
│   │   └── styles/              # Global styles
│   ├── index.html               # Main HTML file
│   └── main.ts                  # Application entry point
├── backend/                     # Node.js backend services
│   ├── server.js               # Main server file
│   ├── routes/                 # API route handlers
│   └── conversation-history/   # Database configuration
├── terraform/                  # Infrastructure as Code
│   ├── main.tf                # Main Terraform configuration
│   ├── terraform.tfvars       # Environment variables
│   └── ...
├── dist/                      # Production build output
├── deploy-aws.bat            # CloudFormation deployment
├── deploy-aws-manual.bat     # Manual AWS deployment
├── deploy-terraform.bat      # Terraform deployment
└── README.md                # This file
```

## ⚙️ Configuration

### Environment Files

```bash
# Production environment
.env.production          # Production configuration
.env.production.example  # Template for production settings
```

### AWS Configuration

```json
// aws-deploy.json
{
  "deploymentConfig": {
    "domain": "jouster.org",
    "region": "us-west-2",
    "s3Bucket": "jouster-org-static"
  }
}
```

### Build Configuration

- **Output Path**: `dist/jouster/browser/`
- **Optimization**: Enabled for production
- **Bundle Analysis**: Available via `npm run build:analyze`
- **Source Maps**: Disabled in production

## 🔧 Troubleshooting

### Common Issues

**Build Errors:**
```bash
npm ci --production=false  # Clean install dependencies
npm run build             # Rebuild application
```

**AWS Deployment Issues:**
```bash
aws configure list        # Verify AWS credentials
aws s3 ls                # Test S3 access
```

**Database Connection:**
```bash
npm run db:status         # Check DynamoDB Local
docker ps                # Verify containers are running
```

### Performance Monitoring

```bash
npm run check:ports       # Check if ports are available
npm run troubleshoot      # Run diagnostic checks
curl -X GET "http://localhost:3000/health"  # Backend health check
```

## 📊 Performance

- **Initial Load**: 96.75 kB compressed (excellent)
- **Time to Interactive**: < 2 seconds
- **Lighthouse Score**: 90+ (Performance, Accessibility, SEO)
- **Global CDN**: CloudFront edge locations worldwide

## 🔐 Security

- **HTTPS**: Available through CloudFront (future deployment)
- **CORS**: Properly configured for cross-origin requests
- **IAM**: Least-privilege AWS permissions
- **Content Security Policy**: Implemented for XSS protection

## 📈 Monitoring & Analytics

### Current Monitoring
- **Server Logs**: Available in backend/logs/
- **Error Tracking**: Console-based logging
- **Performance**: Chrome DevTools recommended

### Future Monitoring (Terraform Deployment)
- **CloudWatch**: AWS native monitoring
- **API Gateway Logs**: Request/response logging
- **DynamoDB Metrics**: Database performance tracking

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch: `git checkout -b feature/amazing-feature`
3. Commit changes: `git commit -m 'Add amazing feature'`
4. Push to branch: `git push origin feature/amazing-feature`
5. Open a Pull Request

## 📜 License

This project is licensed under the MIT License - see the LICENSE file for details.

## 🆘 Support

- **GitHub Issues**: [Report bugs or request features](https://github.com/beffjarker/Jouster/issues)
- **Documentation**: See `docs/` directory for detailed guides
- **API Documentation**: Available at `/api/docs` when server is running

## 🎯 Roadmap

### Phase 1: Current (✅ Complete)
- [x] Angular application with Flash experiments
- [x] AWS S3 static website hosting
- [x] Production build optimization
- [x] Basic conversation history functionality

### Phase 2: Infrastructure Enhancement
- [ ] Terraform infrastructure deployment
- [ ] AWS Lambda serverless backend
- [ ] CloudFront CDN with custom domain
- [ ] AWS DynamoDB migration

### Phase 3: Advanced Features
- [ ] Real-time WebSocket connections
- [ ] Advanced analytics dashboard
- [ ] Mobile app development
- [ ] API rate limiting and caching

---

**Live Site**: [http://jouster-org-static.s3-website-us-east-1.amazonaws.com](http://jouster-org-static.s3-website-us-east-1.amazonaws.com)

Built with ❤️ using Angular and AWS
