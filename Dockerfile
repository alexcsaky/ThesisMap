FROM node:22-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY . .
ENV PORT=3000
EXPOSE 3000
# Keys (optional) come from the environment: ANTHROPIC_API_KEY, RELIABILITY_API_URL, RELIABILITY_API_KEY
CMD ["node", "src/server.js"]
