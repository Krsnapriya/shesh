# Shesh: zero-dependency Node server. No secret keys required to start.
FROM node:20-alpine
WORKDIR /app
COPY package.json server.mjs sarvam-mock.mjs vercel.json ./
COPY channels ./channels
COPY providers ./providers
COPY public ./public
ENV NODE_ENV=production PORT=3000
EXPOSE 3000
USER node
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:3000/api/capabilities >/dev/null || exit 1
CMD ["node", "server.mjs"]
