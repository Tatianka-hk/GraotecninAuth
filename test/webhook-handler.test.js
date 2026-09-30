import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDealLogEntry } from '../src/webhook-handler.js';

test('builds log entry for created deal', () => {
  const entry = buildDealLogEntry({
    meta: { action: 'create', entity: 'deal', entity_id: '12', id: 'event-1' },
    data: { id: 12, title: 'Test deal', status: 'open', value: 100, currency: 'EUR' },
    previous: null
  });

  assert.equal(entry.action, 'create');
  assert.equal(entry.dealId, 12);
  assert.equal(entry.title, 'Test deal');
  assert.deepEqual(entry.changedFields, []);
});

test('shows changed fields from previous block', () => {
  const entry = buildDealLogEntry({
    meta: { action: 'change', entity: 'deal', entity_id: '12', id: 'event-2' },
    data: { id: 12, title: 'New title', stage_id: 5 },
    previous: { title: 'Old title', stage_id: 4 }
  });

  assert.equal(entry.action, 'change');
  assert.deepEqual(entry.changedFields.sort(), ['stage_id', 'title']);
});

test('ignores non-deal webhook', () => {
  const entry = buildDealLogEntry({
    meta: { action: 'change', entity: 'person' },
    data: { id: 1 }
  });

  assert.equal(entry, null);
});
