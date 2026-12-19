import { expect, test, type Page } from '@playwright/test';

// Two pages of one browser find each other on the connection test page and link.
// ?sig=local swaps the internet lookup for a same-browser channel, so this checks
// the WebRTC link itself without depending on public relays.

async function hostAndJoin(host: Page, guest: Page, sig: string): Promise<string> {
  await host.goto(`./net-test.html${sig}`);
  await host.getByRole('button', { name: 'Host a test' }).click();
  const code = (await host.locator('.code').textContent())!.trim();
  expect(code).toMatch(/^[A-Z]{4}$/);
  await guest.goto(`./net-test.html${sig}${sig ? '&' : '?'}join=${code}`);
  return code;
}

test('connection test: two pages link and measure ping (local signalling)', async ({ browser }) => {
  const ctx = await browser.newContext();
  const host = await ctx.newPage(), guest = await ctx.newPage();
  host.on('console', (m) => console.log('host>', m.text()));
  await hostAndJoin(host, guest, '?sig=local');
  try {
    await expect(guest.locator('.state').first()).toHaveText(/Connected/, { timeout: 30000 });
  } finally {
    console.log('HOST LOG\n' + await host.locator('#log').innerText().catch(() => '?'));
    console.log('GUEST LOG\n' + await guest.locator('#log').innerText().catch(() => '?'));
  }
  await expect(host.locator('.state').first()).toHaveText(/Connected/, { timeout: 30000 });
  await expect(guest.locator('.ping .big').first()).toContainText('ms', { timeout: 15000 });
  console.log('NET local:', await guest.locator('#links').innerText());
  await ctx.close();
});

// Same, through the real public lookup servers. Needs internet; CI runs it as a
// health check of the relays (it can fail when they're slow without breaking the build).
test('connection test: link through public relays', async ({ browser }) => {
  test.skip(!process.env.NET_RELAYS, 'set NET_RELAYS=1 to test through the public relays');
  const ctx = await browser.newContext();
  const host = await ctx.newPage(), guest = await ctx.newPage();
  await hostAndJoin(host, guest, '');
  await expect(guest.locator('.state').first()).toHaveText(/Connected/, { timeout: 45000 });
  console.log('NET relays:', await guest.locator('#sig').innerText(), '|', await guest.locator('#links').innerText());
  await ctx.close();
});
