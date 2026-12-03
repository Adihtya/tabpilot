# Playwright Patterns for Browser Automation

## Selector Priority Chain

Always prefer in this order:
1. **Role + Name** — `page.getByRole('button', { name: 'Submit' })`
2. **Label** — `page.getByLabel('Email')`
3. **Placeholder** — `page.getByPlaceholder('Enter email')`
4. **Test ID** — `page.getByTestId('submit-btn')`
5. **Text** — `page.getByText('Submit', { exact: true })`
6. **CSS Selector** — `page.locator('button.submit')` (last resort)

## Waiting Patterns

```javascript
// Wait for network to settle (best for SPAs)
await page.waitForLoadState('networkidle');

// Wait for specific element
await page.waitForSelector('text=Welcome');

// Wait for navigation after click
await Promise.all([
  page.waitForNavigation({ waitUntil: 'networkidle' }),
  page.click('button.submit')
]);

// Wait for element to be visible and enabled
await page.locator('button.submit').waitFor({ state: 'visible' });
await page.locator('button.submit').waitFor({ state: 'attached' });
```

## Frame & Shadow DOM Handling

```javascript
// Iframe
const frame = page.frameLocator('iframe[name="app-frame"]');
await frame.locator('button').click();

// Shadow DOM
const shadowHost = page.locator('custom-element');
const shadowRoot = await shadowHost.evaluate(el => el.shadowRoot);
await shadowRoot.locator('button').click();
```

## Anti-Flake Patterns

```javascript
// Retry with exponential backoff
async function retry(fn, retries = 3, baseDelay = 1000) {
  for (let i = 0; i < retries; i++) {
    try { return await fn(); }
    catch (e) { if (i === retries - 1) throw e; await new Promise(r => setTimeout(r, baseDelay * 2 ** i)); }
  }
}

// Use locator.count() before acting to detect ambiguity
const buttons = page.getByRole('button', { name: 'Save' });
const count = await buttons.count();
if (count > 1) throw new Error('Ambiguous target');
```

## Headful vs Headless

- **Headful** (`headless: false`): Required for sign-in handoff, visual debugging, sites that block headless
- **Headless** (`headless: true`): Faster, lower memory, CI-friendly
- This skill defaults to **headful** for sign-in handoff support

## Console & Error Capture

```javascript
page.on('console', msg => console.log(`[${msg.type()}] ${msg.text()}`));
page.on('pageerror', err => console.error(`[Page Error] ${err.message}`));
page.on('requestfailed', req => console.error(`[Request Failed] ${req.url()} ${req.failure()?.errorText}`));
```

## Screenshot on Failure

```javascript
try {
  await action();
} catch (e) {
  await page.screenshot({ path: `failure-${Date.now()}.png`, fullPage: true });
  throw e;
}
```

## Element State Verification

```javascript
// Check if draft was saved
const savedIndicator = page.locator('text=Saved, text=Draft saved, [aria-label*="saved" i]');
const isSaved = await savedIndicator.count() > 0;

// Check if element has specific text
const draftText = await page.locator('[role="textbox"]').inputValue();
const matches = draftText.includes('expected text');
```

## Memory Management

```javascript
// Close contexts, not just pages
await context.close();

// Reuse browser, create new contexts per session
const browser = await chromium.launch();
const context1 = await browser.newContext();
const context2 = await browser.newContext(); // Isolated session
```