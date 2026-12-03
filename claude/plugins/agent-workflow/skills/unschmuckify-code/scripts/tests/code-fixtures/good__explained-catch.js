function closeQuietly(socket) {
  try {
    socket.close();
  } catch (e) {
    // close() throws when the peer already closed; the socket is gone either way.
  }
}
