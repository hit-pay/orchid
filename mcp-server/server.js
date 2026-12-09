/**
 * OrchidUI MCP server — Streamable HTTP transport.
 *
 *   npm run mcp            # from repo root, after `npm run build:json`
 *   POST /mcp              # MCP endpoint (stateless: every request is self-contained)
 *   GET  /health           # liveness + catalog stats
 *
 * Stateless mode is deliberate: the server only serves read-only docs, and on
 * Fly.io machines scale to zero / run in parallel, so in-memory sessions would
 * be lost or split between machines anyway.
 */

import express from 'express'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import path from 'path'
import { fileURLToPath } from 'url'
import { loadCatalog } from './lib/catalog.js'
import { createMcpServer, SERVER_NAME, SERVER_VERSION } from './lib/mcp.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const PUBLIC_DIR = process.env.ORCHID_PUBLIC_DIR ?? path.resolve(__dirname, '../public')

const catalog = loadCatalog(PUBLIC_DIR)

const app = express()
app.use(express.json({ limit: '1mb' }))

function jsonRpcError(res, status, code, message) {
  res.status(status).json({ jsonrpc: '2.0', error: { code, message }, id: null })
}

app.post('/mcp', async (req, res) => {
  const server = createMcpServer(catalog)
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined })
  res.on('close', () => {
    transport.close()
    server.close()
  })
  try {
    await server.connect(transport)
    await transport.handleRequest(req, res, req.body)
  } catch (err) {
    console.error('MCP request failed:', err)
    if (!res.headersSent) jsonRpcError(res, 500, -32603, 'Internal server error')
  }
})

// Stateless server: no server-initiated SSE stream and no sessions to delete.
const methodNotAllowed = (_req, res) =>
  jsonRpcError(res, 405, -32000, 'Method not allowed. Use POST /mcp.')
app.get('/mcp', methodNotAllowed)
app.delete('/mcp', methodNotAllowed)

app.get('/health', (_req, res) =>
  res.json({
    status: 'ok',
    name: SERVER_NAME,
    version: SERVER_VERSION,
    components: catalog.components.length,
    packages: catalog.meta
  })
)

const PORT = process.env.PORT ?? 3333
app.listen(PORT, () => {
  console.log(
    `OrchidUI MCP server (${catalog.components.length} components) at http://localhost:${PORT}/mcp`
  )
})
