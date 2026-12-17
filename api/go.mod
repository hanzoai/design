module hanzo.ai/design/api

go 1.27.1

// Dependencies will be added as subsystems are mounted per HIP-0106.

// --- /v1/deploy engine embed (argo gitops-engine, in-process) ---
require (
	hanzo.ai/cloud v1.801.678
	hanzo.ai/namespace v1.2.1
	hanzo.ai/sqlite v0.5.12
	zap-proto.io/zip v1.37.50
)

require (
	filippo.io/edwards25519 v1.2.0 // indirect
	github.com/ALTree/bigfloat v0.2.0 // indirect
	github.com/andybalholm/brotli v1.2.2 // indirect
	github.com/beorn7/perks v1.0.1 // indirect
	github.com/cenkalti/backoff v2.2.1+incompatible // indirect
	github.com/cespare/xxhash/v2 v2.3.0 // indirect
	github.com/cloudflare/circl v1.6.3 // indirect
	github.com/coreos/go-semver v0.3.1 // indirect
	github.com/coreos/go-systemd/v22 v22.7.0 // indirect
	github.com/cronokirby/saferith v0.33.0 // indirect
	github.com/decred/dcrd/dcrec/secp256k1/v4 v4.4.1 // indirect
	github.com/dgryski/go-rendezvous v0.0.0-20200823014737-9f7001d12a5f // indirect
	github.com/dunglas/httpsfv v1.1.1 // indirect
	github.com/dustin/go-humanize v1.0.1 // indirect
	github.com/fasthttp/websocket v1.5.12 // indirect
	github.com/fxamacker/cbor/v2 v2.9.2 // indirect
	github.com/go-faster/city v1.0.1 // indirect
	github.com/go-faster/errors v0.7.1 // indirect
	github.com/go-ini/ini v1.67.0 // indirect
	github.com/go-jose/go-jose/v4 v4.1.4 // indirect
	github.com/go-logr/logr v1.4.3 // indirect
	github.com/go-logr/stdr v1.2.2 // indirect
	github.com/gofiber/schema v1.7.1 // indirect
	github.com/gofiber/utils/v2 v2.0.4 // indirect
	github.com/gogo/protobuf v1.3.2 // indirect
	github.com/golang-jwt/jwt/v5 v5.3.1 // indirect
	github.com/golang/protobuf v1.5.4 // indirect
	github.com/google/go-cmp v0.7.0 // indirect
	github.com/google/uuid v1.6.1-0.20241114170450-2d3c2a9cc518 // indirect
	github.com/gorilla/rpc v1.2.1 // indirect
	github.com/grandcat/zeroconf v1.0.0 // indirect
	github.com/grpc-ecosystem/grpc-gateway/v2 v2.29.0 // indirect
	github.com/gtank/merlin v0.1.1 // indirect
	github.com/gtank/ristretto255 v0.2.0 // indirect
	github.com/hanzo-ds/go v1.0.1 // indirect
	github.com/hanzo-ds/native v0.72.0 // indirect
	github.com/hanzoai/go-openai v1.41.0 // indirect
	github.com/hanzokv/go/v9 v9.22.0 // indirect
	github.com/hanzos3/crc64nvme v1.1.2 // indirect
	github.com/hanzos3/go v1.0.3 // indirect
	github.com/hanzos3/md5-simd v1.1.3 // indirect
	github.com/holiman/uint256 v1.3.2 // indirect
	github.com/jackc/pgpassfile v1.0.0 // indirect
	github.com/jackc/pgservicefile v0.0.0-20240606120523-5a60cdf6a761 // indirect
	github.com/jackc/pgx/v5 v5.13.0 // indirect
	github.com/jackc/puddle/v2 v2.2.3 // indirect
	github.com/klauspost/compress v1.20.0 // indirect
	github.com/klauspost/cpuid/v2 v2.3.0 // indirect
	github.com/klauspost/crc32 v1.3.0 // indirect
	github.com/luxfi/accel v1.3.2 // indirect
	github.com/luxfi/cache v1.3.5 // indirect
	github.com/luxfi/consensus v1.36.98 // indirect
	github.com/luxfi/constants v1.6.4 // indirect
	github.com/luxfi/container v0.2.2 // indirect
	github.com/luxfi/corona v0.10.7 // indirect
	github.com/luxfi/crypto v1.20.14 // indirect
	github.com/luxfi/dkg v0.5.0 // indirect
	github.com/luxfi/geth v1.20.3 // indirect
	github.com/luxfi/ids v1.3.4 // indirect
	github.com/luxfi/kms v1.12.28 // indirect
	github.com/luxfi/lattice/v7 v7.1.8 // indirect
	github.com/luxfi/lens v0.2.1 // indirect
	github.com/luxfi/log v1.6.3 // indirect
	github.com/luxfi/magnetar v1.4.1 // indirect
	github.com/luxfi/math v1.5.1 // indirect
	github.com/luxfi/math/big v0.1.0 // indirect
	github.com/luxfi/mdns v0.2.1 // indirect
	github.com/luxfi/metric v1.11.3 // indirect
	github.com/luxfi/mlwe v0.3.0 // indirect
	github.com/luxfi/mock v0.1.1 // indirect
	github.com/luxfi/pulsar v1.9.2 // indirect
	github.com/luxfi/sampler v1.1.0 // indirect
	github.com/luxfi/threshold v1.12.18 // indirect
	github.com/luxfi/trace v1.4.0 // indirect
	github.com/luxfi/zap v1.2.11 // indirect
	github.com/mattn/go-colorable v0.1.15 // indirect
	github.com/mattn/go-isatty v0.0.22 // indirect
	github.com/miekg/dns v1.1.72 // indirect
	github.com/mimoo/StrobeGo v0.0.0-20220103164710-9a04d6ca976b // indirect
	github.com/molecule-man/go-brrr v1.0.1 // indirect
	github.com/montanaflynn/stats v0.9.0 // indirect
	github.com/mr-tron/base58 v1.3.0 // indirect
	github.com/munnerz/goautoneg v0.0.0-20191010083416-a7dc8b61c822 // indirect
	github.com/nats-io/nats.go v1.50.0 // indirect
	github.com/nats-io/nkeys v0.4.15 // indirect
	github.com/nats-io/nuid v1.0.1 // indirect
	github.com/ncruces/go-strftime v1.0.0 // indirect
	github.com/onsi/ginkgo/v2 v2.29.0 // indirect
	github.com/onsi/gomega v1.40.0 // indirect
	github.com/paulmach/orb v0.13.0 // indirect
	github.com/philhofer/fwd v1.2.0 // indirect
	github.com/pierrec/lz4/v4 v4.1.27 // indirect
	github.com/prometheus/client_golang v1.23.2 // indirect
	github.com/prometheus/client_model v0.6.2 // indirect
	github.com/prometheus/common v0.68.0 // indirect
	github.com/prometheus/otlptranslator v1.0.0 // indirect
	github.com/prometheus/procfs v0.20.1 // indirect
	github.com/quic-go/qpack v0.6.0 // indirect
	github.com/quic-go/quic-go v0.62.0 // indirect
	github.com/quic-go/webtransport-go v0.13.0 // indirect
	github.com/remyoudompheng/bigfft v0.0.0-20230129092748-24d4a6f8daec // indirect
	github.com/robfig/cron/v3 v3.0.1 // indirect
	github.com/rs/xid v1.6.0 // indirect
	github.com/savsgio/gotils v0.0.0-20240704082632-aef3928b8a38 // indirect
	github.com/segmentio/asm v1.2.1 // indirect
	github.com/shopspring/decimal v1.4.0 // indirect
	github.com/stretchr/testify v1.12.1 // indirect
	github.com/supranational/blst v0.3.16 // indirect
	github.com/tinylib/msgp v1.6.4 // indirect
	github.com/valyala/bytebufferpool v1.0.0 // indirect
	github.com/valyala/fasthttp v1.74.0 // indirect
	github.com/x448/float16 v0.8.4 // indirect
	github.com/zeebo/blake3 v0.2.4 // indirect
	go.etcd.io/etcd/api/v3 v3.6.8 // indirect
	go.etcd.io/etcd/client/pkg/v3 v3.6.8 // indirect
	go.etcd.io/etcd/client/v3 v3.6.8 // indirect
	go.opentelemetry.io/auto/sdk v1.2.1 // indirect
	go.opentelemetry.io/otel v1.44.0 // indirect
	go.opentelemetry.io/otel/exporters/prometheus v0.65.0 // indirect
	go.opentelemetry.io/otel/log v0.20.0 // indirect
	go.opentelemetry.io/otel/metric v1.44.0 // indirect
	go.opentelemetry.io/otel/sdk v1.44.0 // indirect
	go.opentelemetry.io/otel/sdk/log v0.20.0 // indirect
	go.opentelemetry.io/otel/sdk/metric v1.44.0 // indirect
	go.opentelemetry.io/otel/trace v1.44.0 // indirect
	go.uber.org/atomic v1.11.0 // indirect
	go.uber.org/mock v0.6.0 // indirect
	go.uber.org/multierr v1.11.0 // indirect
	go.uber.org/zap v1.27.1 // indirect
	go.yaml.in/yaml/v3 v3.0.5 // indirect
	golang.org/x/crypto v0.58.0 // indirect
	golang.org/x/exp v0.0.0-20260529124908-c761662dc8c9 // indirect
	golang.org/x/mod v0.42.0 // indirect
	golang.org/x/net v0.61.0 // indirect
	golang.org/x/oauth2 v0.37.0 // indirect
	golang.org/x/sync v0.25.0 // indirect
	golang.org/x/sys v0.50.0 // indirect
	golang.org/x/text v0.44.0 // indirect
	golang.org/x/time v0.15.0 // indirect
	golang.org/x/tools v0.52.0 // indirect
	gonum.org/v1/gonum v0.17.0 // indirect
	google.golang.org/genproto/googleapis/api v0.0.0-20260615183401-62b3387ff324 // indirect
	google.golang.org/genproto/googleapis/rpc v0.0.0-20260819154853-08b0e4226688 // indirect
	google.golang.org/grpc v1.81.1 // indirect
	google.golang.org/protobuf v1.36.12 // indirect
	gopkg.in/natefinch/lumberjack.v2 v2.2.1 // indirect
	hanzo.ai/account v0.3.4 // indirect
	hanzo.ai/ai v1.833.392 // indirect
	hanzo.ai/authz v1.10.48 // indirect
	hanzo.ai/cek v0.2.12 // indirect
	hanzo.ai/csqlite v0.1.4 // indirect
	hanzo.ai/dbx v1.17.6 // indirect
	hanzo.ai/decimal v0.1.3 // indirect
	hanzo.ai/ha v1.1.2 // indirect
	hanzo.ai/iam v1.34.215 // indirect
	hanzo.ai/money v0.2.6 // indirect
	hanzo.ai/o11y v1.5.105-0.20261215100503-a4daabdcedbd // indirect
	hanzo.ai/orm v0.6.49 // indirect
	hanzo.ai/sqlcipher v0.1.2 // indirect
	hanzo.ai/tasks v1.53.19 // indirect
	hanzo.ai/vfs v0.7.2 // indirect
	modernc.org/libc v1.72.3 // indirect
	modernc.org/mathutil v1.7.1 // indirect
	modernc.org/memory v1.11.0 // indirect
	modernc.org/sqlite v1.51.0 // indirect
	zap-proto.io/fiber/v3 v3.4.2 // indirect
	zap-proto.io/go v1.9.6 // indirect
	zap-proto.io/http v0.3.13 // indirect
	zap-proto.io/mcp v1.0.7 // indirect
	zap-proto.io/md v0.1.1 // indirect
)

replace github.com/apache/thrift => github.com/apache/thrift v0.16.0

replace github.com/uber/jaeger-client-go => github.com/uber/jaeger-client-go v2.28.0+incompatible

replace github.com/abbot/go-http-auth => github.com/containous/go-http-auth v0.4.1-0.20200324110947-a37a7636d23e

replace github.com/mailgun/minheap => github.com/containous/minheap v0.0.0-20190809180810-6e71eb837595

// SQLite: github.com/hanzoai/sqlite is the only engine cloud links. It registers
// the "sqlite" driver under both build tags — cgo through hanzoai/csqlite against
// libsqlcipher, cgo-free through its vendored pure-Go engine and the
// hanzoai/sqlcipher codec VFS. Every store imports that facade, never an engine.
// manifest/sqlite_test.go is that gate: it reads the linked module graph of the
// commands, because database/sql.Register panics on a duplicate driver name at
// init, and a transitive dependency links as hard as a direct one.

replace github.com/krakend/krakend-otel => github.com/hanzoai/krakend-otel v0.13.1

exclude github.com/ugorji/go v0.0.0-20171122102828-84cb69a8af83

// gitops-engine drags the k8s.io/kubernetes staging tree via pkg/utils/kube.
// Pin EVERY staging module to cloud's k8s line (0.35.3) so embedding the engine
// does NOT move the money binary's k8s stack. Proven to build at 0.35.3.
replace (
	k8s.io/api => k8s.io/api v0.36.1
	k8s.io/apiextensions-apiserver => k8s.io/apiextensions-apiserver v0.36.1
	k8s.io/apimachinery => k8s.io/apimachinery v0.36.1
	k8s.io/apiserver => k8s.io/apiserver v0.36.1
	k8s.io/cli-runtime => k8s.io/cli-runtime v0.36.1
	k8s.io/cloud-provider => k8s.io/cloud-provider v0.36.1
	k8s.io/cluster-bootstrap => k8s.io/cluster-bootstrap v0.36.1
	k8s.io/code-generator => k8s.io/code-generator v0.36.1
	k8s.io/component-base => k8s.io/component-base v0.36.1
	k8s.io/component-helpers => k8s.io/component-helpers v0.36.1
	k8s.io/controller-manager => k8s.io/controller-manager v0.36.1
	k8s.io/cri-api => k8s.io/cri-api v0.36.1
	k8s.io/cri-client => k8s.io/cri-client v0.36.1
	k8s.io/csi-translation-lib => k8s.io/csi-translation-lib v0.36.1
	k8s.io/dynamic-resource-allocation => k8s.io/dynamic-resource-allocation v0.36.1
	k8s.io/endpointslice => k8s.io/endpointslice v0.36.1
	k8s.io/externaljwt => k8s.io/externaljwt v0.36.1
	k8s.io/kms => k8s.io/kms v0.36.1
	k8s.io/kube-aggregator => k8s.io/kube-aggregator v0.36.1
	k8s.io/kube-controller-manager => k8s.io/kube-controller-manager v0.36.1
	k8s.io/kube-proxy => k8s.io/kube-proxy v0.36.1
	k8s.io/kube-scheduler => k8s.io/kube-scheduler v0.36.1
	k8s.io/kubectl => k8s.io/kubectl v0.36.1
	k8s.io/kubelet => k8s.io/kubelet v0.36.1
	k8s.io/kubernetes => k8s.io/kubernetes v1.36.1
	k8s.io/legacy-cloud-providers => k8s.io/legacy-cloud-providers v0.36.1
	k8s.io/metrics => k8s.io/metrics v0.36.1
	k8s.io/mount-utils => k8s.io/mount-utils v0.36.1
	k8s.io/pod-security-admission => k8s.io/pod-security-admission v0.36.1
	k8s.io/sample-apiserver => k8s.io/sample-apiserver v0.36.1
	k8s.io/sample-cli-plugin => k8s.io/sample-cli-plugin v0.36.1
	k8s.io/sample-controller => k8s.io/sample-controller v0.36.1
)

// github.com/google/flatbuffers/go is a SUBMODULE whose package path is also
// served by the parent module, which luxfi/zapdb already brings. Two modules
// supplying one import path is ambiguous and fails the load, so the submodule
// stands down and hanzoai/s3's message_fbs compiles against the parent — same
// import path, so no source moves.
exclude github.com/google/flatbuffers/go v0.0.0-20230108230133-3b8644d32c50

replace k8s.io/cri-streaming => k8s.io/cri-streaming v0.36.1
