package store

import "testing"

func TestFullScan(t *testing.T) {
	if testing.Short() {
		t.Skip("scans 2 GB; run without -short")
	}
	if n := fullScan(); n == 0 {
		t.Fatal("full scan found no rows")
	}
}
