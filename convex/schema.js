import { defineSchema, defineTable } from 'convex/server';
import { v } from 'convex/values';

export default defineSchema({
  account: defineTable({ recoveryHash: v.string(), recoveryWrap: v.string(), seq: v.number(), count: v.number(), createdAt: v.number(),
    dropAt: v.optional(v.number()), dropFrom: v.optional(v.string()), dropTo: v.optional(v.string()) }),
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
  // Envios entre aparelhos: conteúdo cifrado, com validade.
  drops: defineTable({ id: v.string(), from: v.string(), fromName: v.string(), to: v.string(), kind: v.string(), data: v.string(),
    file: v.string(), size: v.number(), at: v.number(), expires: v.number(), got: v.array(v.string()) })
    .index('by_drop', ['id']).index('by_expires', ['expires']).index('by_file', ['file']),
  // Convite de conexão direta (cifrado). Vale 10 minutos.
  signals: defineTable({ sid: v.string(), from: v.string(), to: v.string(), offer: v.string(), answer: v.string(), at: v.number(), expires: v.number() })
    .index('by_sid', ['sid']).index('by_to', ['to']).index('by_expires', ['expires']),
  usage: defineTable({ month: v.string(), bytes: v.number() }),
  audit: defineTable({ at: v.number(), who: v.string(), what: v.string() }).index('by_at', ['at']),
  nonces: defineTable({ n: v.string(), exp: v.number() }).index('by_n', ['n']).index('by_exp', ['exp']),
});
