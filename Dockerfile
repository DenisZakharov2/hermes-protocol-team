FROM node:22.22.2-slim

WORKDIR /app

# Устанавливаем все зависимости (включая devDependencies, т.к. hermes-validate
# полагается на ajv, ajv-formats, js-yaml из devDependencies)
COPY package.json package-lock.json ./
RUN npm ci && npm cache clean --force

COPY . .

# hermes-validate доступен в PATH
ENV PATH="/app/node_modules/.bin:$PATH"

# Не запускаем от root: образ работает от встроенного пользователя node
RUN chown -R node:node /app
USER node

CMD ["node", "bin/hermes-validate.mjs"]
