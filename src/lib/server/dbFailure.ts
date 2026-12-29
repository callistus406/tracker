// Turns a database error into a message the owner can act on, without exposing anything about the
// server (no host names, addresses or driver text). Only fixed sentences leave this function.
export function dbFailure(e: unknown): string {
  const err = e as { name?: string; code?: number | string; message?: string }
  const text = `${err?.name ?? ''} ${err?.message ?? ''}`
  if (/MONGODB_URI is not set/.test(text)) return 'The server has no database address set. Add MONGODB_URI to its environment and redeploy.'
  if (err?.code === 18 || err?.code === 8000 || /bad auth|authentication failed/i.test(text))
    return 'The database refused the server’s login. Check the user name and password in MONGODB_URI (special characters in the password must be URL-encoded).'
  if (/ServerSelection|ReplicaSetNoPrimary|ENOTFOUND|ECONNREFUSED|ETIMEDOUT|querySrv|timed out|MongoNetwork/i.test(text))
    return 'The server could not connect to the database. Check that the database is running and that its network access allows your host (for MongoDB Atlas: Network Access).'
  return 'The database returned an error. Check the server logs.'
}
