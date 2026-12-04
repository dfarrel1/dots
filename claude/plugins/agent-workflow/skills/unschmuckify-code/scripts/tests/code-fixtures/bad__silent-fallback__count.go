package store

func (s *Store) CountOrders(customerID string) (int, error) {
	n, err := s.db.Count("orders", customerID)
	if err != nil { return 0, nil }
	return n, nil
}
