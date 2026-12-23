FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=8080

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY . .
# Downloaded map tiles live here; it must be writable by the unprivileged user.
RUN mkdir -p .cache && chown node:node .cache

USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD wget -qO /dev/null http://127.0.0.1:8080/api/status || exit 1
CMD ["node", "server.js"]
