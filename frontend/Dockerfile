FROM node:20-alpine AS builder

WORKDIR /app
COPY package.json .
RUN npm install
COPY . .
RUN npm run build

FROM node:20-alpine
WORKDIR /app
COPY --from=builder /app/dist ./dist
COPY package.json .
RUN npm install --omit=dev

EXPOSE 4173

# vite preview serves the built app
CMD ["npx", "vite", "preview", "--host", "0.0.0.0", "--port", "4173"]
