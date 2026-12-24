# Codebase Map

```mermaid
---
title: Pulpe workspace areas
---
flowchart TD
    Workspace["Pulpe workspace"]; Frontend["frontend: Angular app"]; Backend["backend-nest: API and Supabase"]; Ios["ios: app and widget"]; Landing["landing: marketing"]; Android["android: app (closed test)"]; Shared["shared: contracts and formulas"]
    Workspace --> Frontend; Workspace --> Backend; Workspace --> Ios; Workspace --> Landing; Workspace --> Android; Workspace --> Shared
```

## Areas
- `frontend/` renders the authenticated web product; `backend-nest/` owns HTTP, domain use cases, persistence, migrations, and generated DB types.
- `ios/` ships the SwiftUI app/widget; `android/` is the Expo app, in closed test; `landing/` is acquisition; `shared/` owns the web, Android and API schemas, types, constants, and pure formulas.

## Entry points
- `frontend/projects/webapp/src/main.ts`, `backend-nest/src/main.ts`, `ios/Pulpe/App/PulpeApp.swift`, `landing/app/(fr)/page.tsx`, `android/src/app/` (Expo Router), `shared/index.ts`.

## Packages
- pnpm workspaces: `pulpe-frontend`, `backend-nest`, `pulpe-landing`, `pulpe-android`, `pulpe-shared`. iOS is outside pnpm.
