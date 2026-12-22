# Big Board has no dependencies beyond Node itself.
FROM node:22-alpine

# time zone data, so the clock follows the zone Home Assistant passes in
RUN apk add --no-cache tzdata

WORKDIR /app
COPY app/ /app/

ENV NODE_ENV=production
EXPOSE 8787
CMD ["node", "server.js"]
