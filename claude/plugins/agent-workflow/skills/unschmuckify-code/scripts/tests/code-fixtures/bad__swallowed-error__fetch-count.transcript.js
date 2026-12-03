async function counts(res) {
  try { const m = await (await fetch('/api/me.json', { credentials: 'include' })).json(); res.karma = m.data.link_karma; res.inbox = m.data.inbox_count; } catch (e) {}
  return res;
}
