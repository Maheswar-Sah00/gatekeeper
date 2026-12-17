# Build from the repository root with -f app/Dockerfile
FROM node:22-bookworm-slim AS build
WORKDIR /srv/app
COPY app/package*.json ./
RUN npm ci --no-audit --no-fund
COPY app/ ./
COPY data/processed/ /srv/data/processed/
COPY data/raw/ /srv/data/raw/
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends gosu libreoffice-calc tesseract-ocr-eng ca-certificates fonts-liberation && rm -rf /var/lib/apt/lists/*
WORKDIR /srv/app
COPY --from=build /srv /srv
RUN mkdir -p /reviews /srv/app/data /srv/app/.ocr-cache && cp /usr/share/tesseract-ocr/*/tessdata/eng.traineddata /srv/app/.ocr-cache/ && chown -R node:node /reviews /srv/app/data /srv/app/.ocr-cache /srv/app/.next
ENV GATEKEEPER_REVIEW_DIR=/reviews NEXT_TELEMETRY_DISABLED=1 NODE_ENV=production
EXPOSE 3000
CMD ["sh","-c","test -n \"$GATEKEEPER_ACCOUNTS\" || { echo 'Set review accounts first'; exit 1; }; chown node:node /reviews && exec gosu node node node_modules/next/dist/bin/next start -H 0.0.0.0 -p \"${PORT:-3000}\""]
