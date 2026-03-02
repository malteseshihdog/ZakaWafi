# ZakaWafi — AI Software Factory

## Overview

ZakaWafi is an AI Software Factory platform designed to automatically generate full-stack web applications, mobile applications (Flutter), and 3D games. It leverages multiple specialized AI agents and features a "Starry Charcoal" dark theme. The platform aims to revolutionize software development by automating the entire process from idea to deployment, enabling rapid prototyping and delivery of high-quality applications and games.

## User Preferences

The user prefers a clean and efficient development environment. When interacting with the AI, the user expects clear communication regarding task decomposition, agent progress, and self-healing processes. They value iterative refinement and the ability to manually intervene and save changes in a live-sync environment. The user requires detailed logs and status updates on agent activities and build processes. Additionally, the user expects a robust version history for project rollbacks and easy deployment options.

## System Architecture

ZakaWafi's architecture is built on a modern stack, emphasizing a futuristic aesthetic and robust functionality.

### Frontend
The frontend uses React with Vite and TypeScript for a fast and type-safe development experience. Key libraries include `wouter` for routing, `TanStack React Query` for state management, and `shadcn/ui` for UI components, all styled with a custom "Starry Charcoal" theme. 3D rendering is handled by Three.js, and code editing features are powered by Monaco Editor. The UI incorporates a "Starry Charcoal" dark theme with electric cyan, violet/purple accents, deep charcoal backgrounds, and futuristic fonts (Oxanium, JetBrains Mono). Special visual effects like `.neon-cyan`, `.glow-card`, and `.glass` are used.

### Backend
The backend is developed with Express and TypeScript, providing a REST API. Data persistence is managed using PostgreSQL with Drizzle ORM. The system supports multi-model AI inference, integrating Gemini 2.5 Pro, GPT-4o, and Claude 4.6 Opus for diverse AI capabilities such as code generation, orchestration, vision analysis, and self-healing.

### Core Features
- **Emergent-style Workspace**: A split-panel builder with a chat panel for AI conversation and agent steps, alongside a right panel for preview, code, and terminal tabs.
- **AI Agent Orchestration**: A CEO Agent decomposes tasks for specialized agents (Frontend, Backend, 3D Artist, DevOps, QA, Security, Asset).
- **Self-Healing Loop**: An autonomous process where AI detects errors, escalates to the CEO Agent for code rewriting, and re-runs to verify fixes.
- **Multi-Model AI Intelligence**: Intelligent routing and fallback mechanisms across different AI models, with cost tracking and configurable build modes (Fast Build/Precision).
- **AI Per-File Code Generation & Iterative Refinement**: AI generates individual code files and can refine existing project files based on user input.
- **3D Workspace**: A Three.js-based environment for 3D project visualization with various themes (satellite radar, city, circuit, galaxy, architecture).
- **Admin Dashboard**: A "Dark Titanium" themed panel for platform owners to manage users, projects, and monitor system KPIs, with role-based access control.
- **Auth System**: Session-based authentication using `express-session`, supporting email/password and magic link logins, integrated with an Auth Guard.
- **Stripe Integration**: Supports a 3-tier subscription model (Free, Pro, Ultra) for monetization, with webhook processing for tier synchronization.
- **Project Lifecycle Management**: Includes project creation, updating, deletion, version history with rollback capabilities, and export options (ZIP, PWA, Android, Flutter).
- **Deployment**: Projects can be deployed to a shareable URL, with publishing options for Google Play, App Store, and web.
- **Live Preview & Inspection System**: Provides real-time iframe previews with hot reloading, responsive viewport toggles, and AI commentary on UI.
- **File Drop Zone**: Enables AI analysis of dropped files (images, code, PDFs) using Gemini Vision for project idea generation or security/quality auditing.
- **Agent Pipeline Visualization**: Real-time task history and team progress bars for the 8 specialized AI agents.

## External Dependencies

- **PostgreSQL**: Primary database for all application data and session storage.
- **Stripe**: For subscription management, payment processing, and webhook handling. Integrated via Replit Connectors API (`stripe-replit-sync`).
- **Google Gemini API**: Used for Gemini 2.5 Pro for orchestration, 3D, vision, code generation, and self-healing.
- **OpenAI API**: Used for GPT-4o for complex logic, debugging, and security audits.
- **Anthropic API**: Used for Claude 4.6 Opus for architecture, code review, and long-context tasks.
- **Monaco Editor**: Integrated for in-browser code editing.
- **Three.js**: Used for 3D rendering and interactive 3D environments.
- **Vite**: Frontend build tool.
- **Docker/Docker Compose**: For containerization and orchestration of the application and its services.
- **Netlify**: For potential static frontend deployment.