package store

import "os"

func Save(path string, data []byte) {
	err := os.WriteFile(path, data, 0o644)
	_ = err
}
