export async function getUser(id: string) {
  try {
    return await api.get(`/users/${id}`);
  } catch (err) {
    console.error(err);
    throw err;
  }
}
