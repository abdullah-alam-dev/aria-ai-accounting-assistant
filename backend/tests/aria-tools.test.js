// Aria's tool catalogue: loads the real module (no database calls are made).
import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import { closeDb } from './helpers.js';

const { toolDeclarations, executeTool, toolLabel } = await import('../services/aria/ledgerTools.js');

describe('Aria ledger tools', () => {
  after(closeDb);

  it('declares the 13 read-only tools, each with a description and a status label', () => {
    const names = toolDeclarations.map((t) => t.name);
    assert.equal(names.length, 13);
    assert.equal(new Set(names).size, 13);
    for (const declaration of toolDeclarations) {
      assert.ok(declaration.description?.length > 20, declaration.name);
      assert.notEqual(toolLabel(declaration.name), 'Working on it', declaration.name);
    }
  });

  it('rejects unknown tools without throwing', async () => {
    const result = await executeTool('drop_all_tables', {}, { userId: 1, user: {}, today: '2026-12-07' });
    assert.match(result.error, /Unknown tool/);
  });

  it('answers help-center searches from the knowledge base', async () => {
    const result = await executeTool('search_help_center', { query: 'how do I create an invoice' }, {});
    assert.equal(result.results[0].topic, 'How to create an invoice');
  });
});
