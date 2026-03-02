# ═══════════════════════════════════════════════════════════════
# ZakaWafi — Multi-stage Dockerfile
# Builds the full-stack app (React frontend + Express backend)
# and includes the Flutter SDK for APK/IPA generation.
#
# Build:  docker build -t zakawafi .
# Run:    docker run -p 5000:5000 --env-file .env zakawafi
# ═══════════════════════════════════════════════════════════════

# ── Stage 1: Builder ─────────────────────────────────────────────
FROM node:20-bookworm-slim AS builder

WORKDIR /app

# Install only what's needed for the build
COPY package*.json ./
RUN npm ci --include=dev

# Copy source and build
COPY . .
RUN npm run build


# ── Stage 2: Flutter + Runtime ───────────────────────────────────
FROM node:20-bookworm-slim AS runtime

# System dependencies
RUN apt-get update && apt-get install -y --no-install-recommends \
    curl \
    git \
    unzip \
    xz-utils \
    zip \
    libglu1-mesa \
    openjdk-17-jdk-headless \
    wget \
    && rm -rf /var/lib/apt/lists/*

# ── Install Flutter SDK ───────────────────────────────────────────
ENV FLUTTER_VERSION=3.24.5
ENV FLUTTER_HOME=/opt/flutter
ENV PATH="$FLUTTER_HOME/bin:$PATH"
ENV ANDROID_HOME=/opt/android-sdk
ENV PATH="$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools:$PATH"

RUN curl -fsSL "https://storage.googleapis.com/flutter_infra_release/releases/stable/linux/flutter_linux_${FLUTTER_VERSION}-stable.tar.xz" \
    -o /tmp/flutter.tar.xz \
    && tar xf /tmp/flutter.tar.xz -C /opt \
    && rm /tmp/flutter.tar.xz \
    && flutter precache --no-ios --no-web --no-macos --no-windows --no-linux-desktop \
    && flutter config --no-analytics \
    && flutter doctor --android-licenses || true

# ── Install Android SDK (command-line tools) ──────────────────────
RUN mkdir -p ${ANDROID_HOME}/cmdline-tools \
    && curl -fsSL "https://dl.google.com/android/repository/commandlinetools-linux-9477386_latest.zip" \
        -o /tmp/cmdtools.zip \
    && unzip -q /tmp/cmdtools.zip -d /tmp/cmdtools \
    && mv /tmp/cmdtools/cmdline-tools ${ANDROID_HOME}/cmdline-tools/latest \
    && rm -rf /tmp/cmdtools /tmp/cmdtools.zip \
    && yes | sdkmanager --licenses || true \
    && sdkmanager "platforms;android-34" "build-tools;34.0.0" "platform-tools"

# ── App setup ────────────────────────────────────────────────────
WORKDIR /app

# Copy production node_modules
COPY package*.json ./
RUN npm ci --omit=dev

# Copy built artifacts from builder
COPY --from=builder /app/dist ./dist

# Create projects directory for AI-generated code
RUN mkdir -p /app/projects

# Non-root user for security
RUN groupadd -r zakawafi && useradd -r -g zakawafi zakawafi \
    && chown -R zakawafi:zakawafi /app /opt/flutter /opt/android-sdk
USER zakawafi

# ── Runtime configuration ─────────────────────────────────────────
ENV NODE_ENV=production
ENV PORT=5000

EXPOSE 5000

HEALTHCHECK --interval=30s --timeout=10s --start-period=15s --retries=3 \
    CMD curl -f http://localhost:5000/api/auth/me || exit 1

CMD ["node", "dist/index.cjs"]
