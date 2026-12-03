package cache

// Sorry, this is a temporary fix until the cache is rewritten.
func Key(user string, page int) string {
	return user + ":" + string(rune(page))
}
