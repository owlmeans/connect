/** The service name of the context the part connects through. */
export const TEST_VALKEY_SERVICE = 'viable-test-kit-valkey'

/**
 * The commands `kit.valkey.command` runs: the ones that read or write the data of keys they NAME, so the client puts the
 * stack's prefix on each. Not here: whatever has no key (the server's own commands, a flush, another database), whatever
 * takes a key it does not declare (a script, a sort by pattern, a copy into another database), and whatever waits for
 * another client.
 */
export const TEST_VALKEY_COMMANDS: readonly string[] = Object.freeze([
  'append', 'bitcount', 'bitfield', 'bitop', 'bitpos', 'decr', 'decrby', 'del', 'exists', 'expire', 'expireat', 'expiretime',
  'geoadd', 'geodist', 'geohash', 'geopos', 'geosearch', 'geosearchstore', 'get', 'getbit', 'getdel', 'getex', 'getrange', 'getset',
  'hdel', 'hexists', 'hget', 'hgetall', 'hincrby', 'hincrbyfloat', 'hkeys', 'hlen', 'hmget', 'hmset', 'hrandfield', 'hscan', 'hset',
  'hsetnx', 'hstrlen', 'hvals', 'incr', 'incrby', 'incrbyfloat', 'lindex', 'linsert', 'llen', 'lmove', 'lmpop', 'lpop', 'lpos',
  'lpush', 'lpushx', 'lrange', 'lrem', 'lset', 'ltrim', 'mget', 'mset', 'msetnx', 'persist', 'pexpire', 'pexpireat', 'pexpiretime',
  'pfadd', 'pfcount', 'pfmerge', 'psetex', 'pttl', 'rename', 'renamenx', 'rpop', 'rpoplpush', 'rpush', 'rpushx', 'sadd', 'scard',
  'sdiff', 'sdiffstore', 'set', 'setbit', 'setex', 'setnx', 'setrange', 'sinter', 'sintercard', 'sinterstore', 'sismember',
  'smembers', 'smismember', 'smove', 'spop', 'srandmember', 'srem', 'sscan', 'strlen', 'sunion', 'sunionstore', 'touch', 'ttl',
  'type', 'unlink', 'xack', 'xadd', 'xautoclaim', 'xclaim', 'xdel', 'xgroup', 'xinfo', 'xlen', 'xpending', 'xrange', 'xread',
  'xreadgroup', 'xrevrange', 'xtrim', 'zadd', 'zcard', 'zcount', 'zdiff', 'zdiffstore', 'zincrby', 'zinter', 'zintercard',
  'zinterstore', 'zlexcount', 'zmpop', 'zmscore', 'zpopmax', 'zpopmin', 'zrandmember', 'zrange', 'zrangebylex', 'zrangebyscore',
  'zrangestore', 'zrank', 'zrem', 'zremrangebylex', 'zremrangebyrank', 'zremrangebyscore', 'zrevrange', 'zrevrangebylex',
  'zrevrangebyscore', 'zrevrank', 'zscan', 'zscore', 'zunion', 'zunionstore',
])
