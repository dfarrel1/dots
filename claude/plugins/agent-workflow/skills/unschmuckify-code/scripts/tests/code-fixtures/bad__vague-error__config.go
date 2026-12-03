package config

import "errors"

func Region(m map[string]string) (string, error) {
	r, ok := m["region"]
	if !ok {
		return "", errors.New("something went wrong")
	}
	return r, nil
}
