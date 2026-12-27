# syntax=docker/dockerfile:1
# Build from the repository root: docker build -f apps/api/Dockerfile --target api .
FROM node:22-alpine AS base
WORKDIR /app
ENV NPM_CONFIG_UPDATE_NOTIFIER=false NPM_CONFIG_FUND=false
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/

FROM base AS build
RUN npm ci --include-workspace-root --workspace @finance/shared --workspace @finance/api
COPY tsconfig.base.json ./
COPY packages/shared packages/shared
COPY apps/api apps/api
RUN npm run build:shared && npm run build -w @finance/api

FROM base AS dependencies
# Prisma's command line tools are both a development and an optional peer dependency, so npm keeps
# them unless the development list is gone. Versions still come from the lock file.
RUN npm pkg delete devDependencies --workspace @finance/api \
  && npm install --omit=dev --omit=peer --no-audit --workspace @finance/shared --workspace @finance/api \
  && mkdir -p apps/api/node_modules packages/shared/node_modules
# Applies database migrations. It needs the development tools, which the app image leaves out.
FROM build AS migrate
USER node
CMD ["npm", "run", "db:deploy", "-w", "@finance/api"]

# The API. The worker runs from the same image with another command.
FROM node:22-alpine AS api
WORKDIR /app
ENV NODE_ENV=production
# The app never installs packages, so the package managers would only add risk.
RUN rm -rf /usr/local/lib/node_modules /usr/local/bin/npm /usr/local/bin/npx \
  /usr/local/bin/corepack /opt/yarn* /usr/local/bin/yarn*
COPY --from=dependencies /app/node_modules node_modules
COPY --from=dependencies /app/packages/shared packages/shared
COPY --from=dependencies /app/apps/api apps/api
COPY --from=build /app/packages/shared/dist packages/shared/dist
COPY --from=build /app/apps/api/dist apps/api/dist
USER node
EXPOSE 4000
CMD ["node", "--enable-source-maps", "apps/api/dist/main.js"]
