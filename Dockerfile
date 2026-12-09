FROM node:24-bookworm-slim AS build

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates curl fonts-dejavu-core unzip \
        libasound2 libfontconfig1 libgl1 libx11-6 libxcursor1 libxi6 libxinerama1 libxkbcommon0 libxrandr2 \
    && rm -rf /var/lib/apt/lists/*

RUN set -eu; \
    version=4.6.3; \
    case "$(dpkg --print-architecture)" in \
        amd64) arch=x86_64; editor_sha=d0bc2113065e481c9c2c2b2c37daa4e8be3fe9e27f0ab9ab0b6096e9a37907f3 ;; \
        arm64) arch=arm64; editor_sha=90c70382eee1542904bf507b9bdc6e62a230ac73fd214bf3887a9e0a4d85aeed ;; \
        *) echo "Unsupported Godot builder architecture" >&2; exit 1 ;; \
    esac; \
    release="https://github.com/godotengine/godot-builds/releases/download/${version}-stable"; \
    editor="Godot_v${version}-stable_linux.${arch}"; \
    curl -fsSL --retry 3 "$release/$editor.zip" -o /tmp/godot.zip; \
    echo "$editor_sha  /tmp/godot.zip" | sha256sum -c -; \
    unzip -p /tmp/godot.zip "$editor" > /usr/local/bin/godot; \
    chmod +x /usr/local/bin/godot; \
    rm /tmp/godot.zip; \
    curl -fsSL --retry 3 "$release/Godot_v${version}-stable_export_templates.tpz" -o /tmp/templates.tpz; \
    echo "3fbe2c0e2dec9d537ab9ec97bcf8da91dcf23357fc51f67092dd068d839290a8  /tmp/templates.tpz" | sha256sum -c -; \
    templates="$HOME/.local/share/godot/export_templates/${version}.stable"; \
    mkdir -p "$templates"; \
    unzip -p /tmp/templates.tpz templates/web_nothreads_release.zip > "$templates/web_nothreads_release.zip"; \
    rm /tmp/templates.tpz

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY game/ ./game/
COPY godot/ ./godot/
COPY scripts/ ./scripts/
COPY server/ ./server/
ARG PDD_GAME_REVISION
RUN npm run build:godot && npm prune --omit=dev

FROM node:24-bookworm-slim
WORKDIR /app
ARG PDD_GAME_REVISION
ENV NODE_ENV=production GAME_HOST=0.0.0.0 PDD_GAME_REVISION=${PDD_GAME_REVISION}
COPY --from=build /app/node_modules/ ./node_modules/
COPY --from=build /app/game/ ./game/
COPY --from=build /app/server/ ./server/
COPY --from=build /app/.game-data/godot/ ./.game-data/godot/
COPY config/ ./config/
EXPOSE 4731
CMD ["node", "--env-file-if-exists=.env", "server/main.mjs"]
