# Unified production image: one Deno process serves both the API and the
# built frontend on a single port (see "Unified architecture" in the app's
# migration notes — same-origin by design, no CORS, no separate frontend
# container).

FROM denoland/deno:2.9.4 AS web-builder
WORKDIR /workspace
COPY deno.json deno.lock ./
COPY api/deno.json ./api/deno.json
COPY web/ ./web/
RUN deno install
RUN cd web && deno task build

FROM denoland/deno:2.9.4 AS runtime
WORKDIR /workspace
COPY deno.json deno.lock ./
COPY api/ ./api/
# Deno needs the config of every workspace member, even the one it doesn't run.
COPY web/deno.json ./web/deno.json
COPY --from=web-builder /workspace/web/dist ./web/dist
RUN cd api && deno cache src/main.ts

ENV ENVIRONMENT=production
EXPOSE 3002

HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --start-interval=2s --retries=3 \
  CMD deno eval "try { const r = await fetch('http://localhost:3002/health'); Deno.exit(r.ok ? 0 : 1); } catch { Deno.exit(1); }"

WORKDIR /workspace/api
ENTRYPOINT []
CMD ["deno", "run", "-A", "src/main.ts"]
