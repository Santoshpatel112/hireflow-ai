FROM node:22-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN ONNXRUNTIME_NODE_INSTALL_CUDA=skip npm ci
COPY tsconfig.json ./
COPY src ./src
RUN npm run build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY package*.json ./
RUN ONNXRUNTIME_NODE_INSTALL_CUDA=skip npm ci --omit=dev
COPY --from=builder /app/dist ./dist
EXPOSE 5001
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget -qO- http://localhost:5001/api/v1/health || exit 1
CMD ["node", "dist/server.js"]
