# Sutrapix website + API + admin panel in one container. Needs Node 22.5+ (built-in SQLite).
FROM node:22-alpine
WORKDIR /app
COPY server/package*.json server/
RUN cd server && npm ci --omit=dev
COPY server server
COPY www www
ENV NODE_ENV=production PORT=8080 DATA_DIR=/data WWW_DIR=/app/www
VOLUME /data
EXPOSE 8080
HEALTHCHECK --interval=30s CMD wget -qO- http://127.0.0.1:8080/api/health || exit 1
CMD ["node", "--disable-warning=ExperimentalWarning", "server/index.js"]
