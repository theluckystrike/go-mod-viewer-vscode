module github.com/acme/payments-gateway

go 1.20

toolchain go1.20.14

require (
	github.com/gin-gonic/gin v1.10.0
	github.com/jackc/pgx/v5 v5.6.0
	github.com/acme/shared-proto v0.0.0-20240812143022-9f8e7d6c5b4a
	go.uber.org/zap v1.27.0
)

require (
	github.com/bytedance/sonic v1.11.6 // indirect
	github.com/gabriel-vasile/mimetype v1.4.3 // indirect
	golang.org/x/net v0.26.0 // indirect
	golang.org/x/sys v0.21.0 // indirect
)

replace github.com/acme/shared-proto => ../shared-proto

exclude github.com/old/unused-pkg v1.0.2

retract (
	v1.0.0 // Broken TLS config
	[v1.1.0, v1.1.2] // Regression in retry loop
)
