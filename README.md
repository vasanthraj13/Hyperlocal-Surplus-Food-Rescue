# Simmer — AI-Powered Hyperlocal Surplus Food Rescue Marketplace

An AI-powered hyperlocal surplus food rescue platform featuring real-time dynamic price decay, 5-minute atomic inventory locks, grounded natural-language ordering, and an interactive Three.js culinary UI—built end-to-end on **Zoho Catalyst** using **Zoho MCP** and **Catalyst Agent Skills**.

---

## 🛠️ AI-Assisted Build Workflow (Zoho MCP + Agent Skills)

This application was built using Zoho's AI-first development stack, allowing any AI coding assistant (**Gemini CLI**, **Claude Code**, **Antigravity**, **Cursor**, **GitHub Copilot**, or **Windsurf**) to provision cloud resources, generate full-stack code, and deploy directly:

1. **Connect Zoho Catalyst MCP Server:**
   * Add `https://catalyst.zohomcp.in/mcp/message` (India DC) or `https://catalyst.zohomcp.com/mcp/message` to your AI assistant's MCP config and authorize via Zoho OAuth.
2. **Install Catalyst Agent Skills:**
   ```bash
   npx skills add catalystbyzoho/agent-skills


   mcp server , prompt , build , deploy
