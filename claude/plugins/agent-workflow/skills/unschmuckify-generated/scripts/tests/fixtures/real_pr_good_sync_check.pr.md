The ssh fallback copied any JSON line, so a line the live path refuses (unknown level, bad or future ts, oversize, invalid v2 event) could cross by ssh and reach every session's context. sync-ssh now applies the same rules as the daemon's wire check before copying in either direction.

Regression test: `TestSyncSSHCopiesMissingLinesBothWays` holds a refused line on the other computer and checks it is not pulled. `go vet` and `go test ./...` pass on the second computer.
