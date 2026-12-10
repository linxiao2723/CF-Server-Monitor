import assert from 'node:assert/strict';
import test from 'node:test';

import { readDb } from '../src/utils/read-db.js';

test('readDb uses a first-unconstrained session when withSession exists', () => {
  const session = { prepare() {} };
  const calls = [];
  const env = {
    DB: {
      withSession(constraint) {
        calls.push(constraint);
        return session;
      }
    }
  };
  assert.equal(readDb(env), session);
  assert.deepEqual(calls, ['first-unconstrained']);
});

test('readDb falls back to the primary binding without withSession', () => {
  const db = { prepare() {} };
  assert.equal(readDb({ DB: db }), db);
});

test('readDb falls back when withSession throws', () => {
  const db = {
    withSession() {
      throw new Error('sessions unavailable');
    }
  };
  assert.equal(readDb({ DB: db }), db);
});
