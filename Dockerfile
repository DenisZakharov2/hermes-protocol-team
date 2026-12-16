# Пин Node зеркалит .node-version в корне: Docker не умеет читать файл в FROM,
# поэтому при смене версии обновлять оба места (см. TECHNICAL_README).
ARG NODE_VERSION=22.22.2
FROM node:${NODE_VERSION}-slim

WORKDIR /app

# Устанавливаем все зависимости (включая devDependencies для генераторов;
# runtime hermes-validate нужны ajv и ajv-formats из dependencies)
COPY package.json package-lock.json ./
RUN npm ci && npm cache clean --force

COPY . .

# hermes-validate доступен в PATH
ENV PATH="/app/node_modules/.bin:$PATH"

# Не запускаем от root: образ работает от встроенного пользователя node
RUN chown -R node:node /app
USER node

CMD ["node", "bin/hermes-validate.mjs"]
