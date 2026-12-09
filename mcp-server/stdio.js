/**
 * OrchidUI MCP server — stdio transport, for local agents that launch the
 * server as a subprocess (no HTTP server needed):
 *
 *   claude mcp add orchidui -- node /path/to/orchid/mcp-server/stdio.js
 *
 * Requires `npm run build:json` to have been run in the repo root.
 * Logs go to stderr; stdout is reserved for the MCP protocol.
 */

import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import path from 'path'
import { fileURLToPath } from 'url'
import { loadCatalog } from './lib/catalog.js'
import { createMcpServer } from './lib/mcp.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const PUBLIC_DIR = process.env.ORCHID_PUBLIC_DIR ?? path.resolve(__dirname, '../public')

try {
  const catalog = loadCatalog(PUBLIC_DIR)
  await createMcpServer(catalog).connect(new StdioServerTransport())
  console.error(`OrchidUI MCP server (stdio, ${catalog.components.length} components) ready`)
} catch (err) {
  console.error(err.message)
  process.exit(1)
}
