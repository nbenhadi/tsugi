FROM node:22-alpine AS build
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile --ignore-scripts
COPY tsconfig.json tsup.config.ts ./
COPY src ./src
ARG REVISION=
ENV TSUGI_REVISION=$REVISION
RUN pnpm build

FROM node:22-alpine
ENV NODE_ENV=production
ENV NODE_OPTIONS=--max-old-space-size=64
WORKDIR /app
COPY --from=build /app/dist ./dist
USER node
CMD ["node", "dist/bin.js", "start"]
