# syntax=docker/dockerfile:1

# ---------- Stage 1: build the React app (Node is NOT in the final image) ----------
FROM node:20-alpine AS build
WORKDIR /app

# Copy only the dependency files first so Docker can cache `npm ci`
COPY package.json package-lock.json ./
RUN npm ci

COPY . .

# Values injected by Jenkins (docker build --build-arg ...). Defaults are used for local builds.
ARG VITE_BUILD_NUMBER=local
ARG VITE_GIT_COMMIT=unknown
ARG VITE_DEPLOYED_AT=unknown
ENV VITE_BUILD_NUMBER=$VITE_BUILD_NUMBER \
    VITE_GIT_COMMIT=$VITE_GIT_COMMIT \
    VITE_DEPLOYED_AT=$VITE_DEPLOYED_AT

# Uses .env.production automatically
RUN npm run build

# ---------- Stage 2: serve the static files with Nginx ----------
FROM nginx:1.27-alpine AS production

RUN rm -f /etc/nginx/conf.d/default.conf
COPY nginx/default.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 80

# Docker marks the container "healthy" only if /health answers
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1/health || exit 1

CMD ["nginx", "-g", "daemon off;"]
