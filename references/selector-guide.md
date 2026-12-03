# Selector Guide for Browser Automation

## Priority Order (Best to Worst)

### 1. Role + Name (Most Stable)
```javascript
// Best: Semantic, accessible, survives redesign
page.getByRole('button', { name: 'Submit' })
page.getByRole('link', { name: 'Sign in' })
page.getByRole('textbox', { name: 'Email address' })
page.getByRole('checkbox', { name: 'Remember me' })
page.getByRole('radio', { name: 'Option A' })
page.getByRole('combobox', { name: 'Country' })
page.getByRole('tab', { name: 'Profile' })
page.getByRole('menuitem', { name: 'Settings' })
page.getByRole('heading', { name: 'Welcome', level: 1 })
```

### 2. Label (Form Fields)
```javascript
// Good for inputs with associated labels
page.getByLabel('Email')
page.getByLabel('Password')
```

### 3. Placeholder (Inputs)
```javascript
// Okay when no label, but placeholder can change
page.getByPlaceholder('Enter your email')
```

### 4. Test ID (Developer-Added)
```javascript
// Stable if team maintains them
page.getByTestId('submit-button')
page.getByTestId('login-form')
```

### 5. Exact Text (Visible Text)
```javascript
// Fragile: text changes, translations, dynamic content
page.getByText('Submit', { exact: true })
page.getByText('Welcome back!')
```

### 6. CSS Selector (Last Resort)
```javascript
// Most fragile: breaks on any DOM change
page.locator('button.submit-btn')
page.locator('#login-form > div > button')
page.locator('form >> button[type="submit"]')
```

## Target Object Format (for MCP tools)

```json
{
  "role": "button",
  "name": "Reply",
  "selector": "button[aria-label='Reply']"
}
```

**Rules:**
- Provide `role` + `name` as primary (most reliable)
- Provide `selector` as fallback only
- Never use selector alone unless role/name impossible

## Common Role Mappings

| HTML Element | Default Role | Best Selector |
|--------------|--------------|---------------|
| `<button>` | button | `getByRole('button', {name})` |
| `<a href>` | link | `getByRole('link', {name})` |
| `<input type="text">` | textbox | `getByRole('textbox', {name})` or `getByLabel` |
| `<input type="email">` | textbox | `getByLabel` |
| `<input type="password">` | textbox | `getByLabel` |
| `<textarea>` | textbox | `getByLabel` |
| `<select>` | combobox | `getByLabel` |
| `<input type="checkbox">` | checkbox | `getByRole('checkbox', {name})` |
| `<input type="radio">` | radio | `getByRole('radio', {name})` |
| `<div role="button">` | button | `getByRole('button', {name})` |
| `<div role="dialog">` | dialog | `getByRole('dialog', {name})` |
| `<img alt="...">` | img | `getByRole('img', {name})` or `getByAltText` |

## Disambiguation Strategies

### When Multiple Elements Match

**1. Add Context from Snapshot**
```javascript
// Snapshot returns context field
{ "role": "button", "name": "Reply", "context": "In thread: Priya Sharma — Meeting invite" }

// Use context to pick the right one
const target = { role: 'button', name: 'Reply' };
const snapshot = await browser_snapshot(sessionId);
const match = snapshot.elements.find(e => e.context.includes('Priya Sharma'));
```

**2. Use Parent Selector**
```javascript
// Target within specific container
{ "role": "button", "name": "Reply", "selector": "tr:has-text('Priya Sharma') >> button[aria-label='Reply']" }
```

**3. Nth Match (Avoid)**
```javascript
// Fragile - order changes
{ "selector": "button[aria-label='Reply']:nth-of-type(2)" }
```

## Special Cases

### Dynamic/Generated Content
```javascript
// Wait for element to appear
await page.waitForSelector('text=Expected text');
await browser_click(sessionId, { role: 'button', name: 'Dynamic Button' });
```

### Shadow DOM
```javascript
// Use evaluate to pierce shadow root
await page.evaluate(() => {
  document.querySelector('custom-element').shadowRoot.querySelector('button').click();
});
```

### Iframes
```javascript
// Playwright frameLocator
const frame = page.frameLocator('iframe#app-frame');
await frame.getByRole('button', { name: 'Submit' }).click();
```

### File Uploads
```javascript
await page.setInputFiles('input[type="file"]', '/path/to/file.pdf');
```

## Anti-Patterns to Avoid

| Anti-Pattern | Problem | Fix |
|--------------|---------|-----|
| `page.locator('div > div > button')` | Extremely fragile | Use role+name |
| `page.getByText('Click here')` | Text changes, i18n | Use role+name |
| `:nth-child(3)` | Order changes | Use context/parent |
| `id="btn-123"` (auto-generated) | Regenerates on deploy | Use test-id or role+name |
| `class="btn-primary"` | CSS changes | Use role+name |

## Snapshot Output Format

The `snapshot` tool returns elements in this format:

```json
[
  {
    "index": 0,
    "role": "textbox",
    "name": "Search mail",
    "selector": "input[aria-label='Search mail']",
    "context": ""
  },
  {
    "index": 1,
    "role": "button",
    "name": "Reply",
    "selector": "button[aria-label='Reply']",
    "context": "In thread: Priya Sharma — Meeting invite"
  }
]
```

**Always use `role` + `name` from snapshot for subsequent `click`/`type` calls.**