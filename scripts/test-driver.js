/**
 * Integration test for browser-driver.js
 */

import * as driver from './browser-driver.js';

async function runTest() {
  console.log('=== Browser Automation Driver Test ===\n');

  // Test 1: Doctor
  console.log('1. Doctor check:');
  const doctorResult = await driver.doctor();
  console.log(JSON.stringify(doctorResult, null, 2));
  console.log();

  // Test 2: Open
  console.log('2. Open example.com:');
  const openResult = await driver.open('https://example.com', { waitUntil: 'domcontentloaded' });
  console.log(JSON.stringify(openResult, null, 2));
  const sessionId = openResult.sessionId;
  console.log();

  // Test 3: Snapshot
  console.log('3. Snapshot page:');
  const snapshotResult = await driver.snapshot(sessionId, { includeText: true, maxElements: 20 });
  console.log(JSON.stringify(snapshotResult, null, 2));
  console.log();

  // Test 4: Wait for network idle
  console.log('4. Wait for network idle:');
  const waitResult = await driver.waitFor(sessionId, 'networkidle', 10000);
  console.log(JSON.stringify(waitResult, null, 2));
  console.log();

  // Test 5: Close
  console.log('5. Close session:');
  const closeResult = await driver.close(sessionId);
  console.log(JSON.stringify(closeResult, null, 2));
  console.log();

  console.log('=== All tests completed ===');
}

runTest().catch(console.error);