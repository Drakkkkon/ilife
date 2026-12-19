FROM node:22-alpine
WORKDIR /app/server
COPY server/package.json server/package-lock.json ./
RUN npm ci --omit=dev
COPY server/index.mjs server/oauth.mjs server/store.mjs ./
COPY src/js/bridge-schema.js /app/src/js/bridge-schema.js
RUN mkdir -p /app/server/private && chown -R node:node /app/server/private
USER node
ENV PORT=8787 HOST=0.0.0.0 ILIFE_DATA_FILE=/app/server/private/bridge.enc
EXPOSE 8787
CMD ["node","index.mjs"]
