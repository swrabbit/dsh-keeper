import test from 'node:test';
import assert from 'node:assert/strict';
import { loadSessionStats } from './helpers.js';

const { computeSessionStats } = loadSessionStats();
const NOW = Date.UTC(2026, 11, 6, 12, 0, 0);
const DAY = 24 * 60 * 60 * 1000;

const sessions = [
  { id: 's1', title: 'one', workspaceId: 'ws1', workspaceTitle: 'Work', sizeBytes: 1000, messageCount: 10, updatedAt: NOW - 1 * DAY, running: true },
  { id: 's2', title: 'two', workspaceId: 'ws1', workspaceTitle: 'Work', sizeBytes: 3000, messageCount: 3, updatedAt: NOW - 10 * DAY },
  { id: 's3', title: 'three', workspaceId: 'ws2', workspaceTitle: 'Play', sizeBytes: 2000, messageCount: 20, updatedAt: NOW - 2 * DAY, blank: true },
  { id: 's4', title: 'four', workspaceId: 'ws2', workspaceTitle: 'Play', sizeBytes: 500, messageCount: 1, updatedAt: NOW - 40 * DAY, archived: true },
  { id: 's5', title: 'five', workspaceId: 'ws3', workspaceTitle: 'Other', sizeBytes: 4000, messageCount: 5, updatedAt: NOW - 3 * DAY },
  { id: 's6', title: 'six', workspaceId: 'ws3', workspaceTitle: 'Other', sizeBytes: 100, messageCount: 0 },
];

test('aggregates all sessions when no range is set', () => {
  const stats = computeSessionStats(sessions, { now: NOW });
  assert.equal(stats.total, 6);
  assert.equal(stats.size, 10600);
  assert.equal(stats.messages, 39);
  assert.equal(stats.running, 1);
  assert.equal(stats.blank, 1);
  assert.equal(stats.archived, 1);
});

test('filters by recent activity range', () => {
  const week = computeSessionStats(sessions, { range: 7, now: NOW });
  assert.equal(week.total, 3);
  assert.equal(week.size, 7000);
  assert.equal(week.messages, 35);

  const month = computeSessionStats(sessions, { range: 30, now: NOW });
  assert.equal(month.total, 4);
  assert.equal(month.size, 10000);
});

test('filters by workspace', () => {
  const stats = computeSessionStats(sessions, { workspaceId: 'ws1', now: NOW });
  assert.equal(stats.total, 2);
  assert.equal(stats.size, 4000);
  assert.equal(stats.messages, 13);
  assert.equal(stats.running, 1);
});

test('groups workspaces by size and computes last activity', () => {
  const stats = computeSessionStats(sessions, { now: NOW });
  assert.deepEqual(
    stats.workspaces.map((row) => [row.id, row.total, row.size, row.messages]),
    [
      ['ws3', 2, 4100, 5],
      ['ws1', 2, 4000, 13],
      ['ws2', 2, 2500, 21],
    ],
  );
  assert.equal(stats.workspaces[0].lastAt, NOW - 3 * DAY);
});

test('top lists are sorted by the requested metric', () => {
  const stats = computeSessionStats(sessions, { now: NOW });
  assert.equal(stats.topBySize[0].id, 's5');
  assert.equal(stats.topByMessages[0].id, 's3');
  const topTwo = computeSessionStats(sessions, { now: NOW }).topBySize.slice(0, 2).map((row) => row.id);
  assert.deepEqual(topTwo, ['s5', 's2']);
});
