import { defineSchema, defineTable } from 'convex/server';
import { v } from 'convex/values';

export default defineSchema({
  account: defineTable({ recoveryHash: v.string(), recoveryWrap: v.string(), seq: v.number(), count: v.number(), createdAt: v.number() }),
  devices: defineTable({
    deviceId: v.string(), key: v.string(), name: v.string(), kind: v.string(), role: v.union(v.literal('dono'), v.literal('restrito')),
    createdAt: v.number(), lastSeen: v.number(), battery: v.string(), net: v.string(), ring: v.number(),
  }).index('by_deviceId', ['deviceId']),
  pairs: defineTable({
    pairId: v.string(), proofHash: v.string(), expires: v.number(), state: v.string(),
    deviceId: v.string(), key: v.string(), name: v.string(), kind: v.string(), role: v.string(), wrap: v.string(),
  }).index('by_pairId', ['pairId']),
  records: defineTable({ key: v.string(), data: v.string(), seq: v.number(), deleted: v.boolean() })
    .index('by_key', ['key']).index('by_seq', ['seq']),
  audit: defineTable({ at: v.number(), who: v.string(), what: v.string() }).index('by_at', ['at']),
  nonces: defineTable({ n: v.string(), exp: v.number() }).index('by_n', ['n']).index('by_exp', ['exp']),
});
