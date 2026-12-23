FROM node:22-alpine
WORKDIR /app
COPY services/package.json services/package-lock.json* ./
RUN npm install --omit=dev
COPY services ./
ENV NODE_ENV=production
CMD ["node", "gateway/index.js"]
