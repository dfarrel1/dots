async function openTabs(ctx, urls) {
  let last;
  for (const u of urls) { last = await ctx.newPage(); await last.goto(u, { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => {}); }
  await last.bringToFront();
}
