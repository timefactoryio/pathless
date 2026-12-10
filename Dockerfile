FROM --platform=$BUILDPLATFORM golang:latest AS builder
WORKDIR /src
ARG TARGETARCH

COPY go.mod main.go ./
COPY zero/ ./zero/
RUN --mount=type=cache,target=/root/.cache/go-build \
	CGO_ENABLED=0 GOARCH=$TARGETARCH go build -ldflags="-s -w" -o /out/pathless .

FROM scratch
COPY --from=builder /out/pathless /pathless
USER 1000
EXPOSE 1000
ENTRYPOINT ["/pathless"]
