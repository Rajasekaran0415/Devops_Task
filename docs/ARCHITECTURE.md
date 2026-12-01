# Architecture and Workflow Diagrams

## Components
| Component | Role |
|---|---|
| React + Vite | UI, built into static files (`dist/`) |
| Nginx (in container) | Serves files, SPA routing, `/health`, security headers |
| Docker / Compose | Packages and runs the app |
| GitHub | Source code, `development` / `production` branches, webhook |
| Jenkins (EC2 #1) | Builds, tests, packages, deploys |
| Docker Hub | Image registry |
| AWS EC2 (#2) + Elastic IP | Runs the container, Security Group + UFW firewall |

## Deployment workflow
```mermaid
flowchart LR
  A[Developer: git push production] --> B[GitHub]
  B -- webhook --> C[Jenkins]
  C --> D[1 Checkout]
  D --> E[2 npm ci]
  E --> F[3 Build]
  F --> G{4 Tests pass?}
  G -- no --> X[Stop + notify]
  G -- yes --> H{5 Docker build ok?}
  H -- no --> X
  H -- yes --> I[6 Push to Docker Hub]
  I --> J[7 SSH deploy to EC2]
  J --> K{8 /health ok?}
  K -- no --> R[Rollback + notify]
  K -- yes --> S[Success + notify]
```

## Sequence of a deployment
```mermaid
sequenceDiagram
  participant Dev
  participant GH as GitHub
  participant J as Jenkins
  participant DH as Docker Hub
  participant EC2 as EC2 (deploy user)
  Dev->>GH: git push production
  GH->>J: webhook (push event)
  J->>GH: checkout code
  J->>J: npm ci, build, test, docker build
  J->>DH: docker push image:tag
  J->>EC2: scp compose + script, ssh deploy-remote.sh
  EC2->>DH: docker compose pull
  EC2->>EC2: up -d, wait until healthy (rollback if not)
  J->>EC2: curl /health (x10)
  J-->>Dev: notification (Slack/email)
```

## Network and ports
```mermaid
flowchart TB
  U[Internet users] -- 80/443 --> SG2
  Me[You: My IP] -- 22 --> SG2
  Me -- 22, 8080 --> SG1
  GH[GitHub webhook IPs] -- 8080 --> SG1
  subgraph SG1[Security Group: Jenkins EC2]
    JK[Jenkins :8080]
  end
  subgraph SG2[Security Group: App EC2 + UFW]
    NG[Docker: nginx container :80]
  end
  JK -- SSH 22 --> SG2
  JK -- HTTPS --> DH[Docker Hub]
  SG2 -- HTTPS pull --> DH
```

## Request path in production
Browser → Elastic IP :80 → Docker port mapping → Nginx in container → `/health` (JSON), `/assets/*` (cached files) or `index.html` (SPA fallback).
