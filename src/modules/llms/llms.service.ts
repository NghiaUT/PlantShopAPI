import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/**
 * Service tạo nội dung tài liệu khám phá `GET /llms.txt` cho AI Agents & Developers (`T-414`, `FR-035`, `ADR-017`).
 */
@Injectable()
export class LlmsService {
  constructor(private readonly configService: ConfigService) {}

  /**
   * Trả về nội dung plain-text cho `GET /llms.txt`.
   */
  getLlmsTxt(): string {
    const publicBaseUrl = this.normalizeUrl(
      this.configService.get<string>('PUBLIC_BASE_URL'),
      'http://localhost:3000',
    );
    const frontendBaseUrl = this.normalizeUrl(
      this.configService.get<string>('FRONTEND_BASE_URL'),
      'http://localhost:5173',
    );
    const mcpPublicUrl = this.normalizeUrl(
      this.configService.get<string>('MCP_PUBLIC_URL'),
      'http://localhost:3001/mcp',
    );

    return [
      '# PlantShop API — Agent Discovery (llms.txt)',
      '',
      '> PlantShop is an e-commerce platform for indoor/outdoor plants, pots, and gardening accessories.',
      '> Capabilities: catalog search, plant match recommendations, shopping plans, care plans, COD & VNPay orders, wishlists, and back-in-stock notifications.',
      '',
      '## MCP Server (Streamable HTTP)',
      `- Endpoint: ${mcpPublicUrl}`,
      '- Guest Mode: Public catalog tools (list_categories, search_products, get_product_detail, recommend_plants) work without authentication (IP rate-limited).',
      `- Customer PAT Setup (Agent Hub): ${frontendBaseUrl}/agent-hub`,
      '',
      '## Authentication & PAT Scopes (Default-Deny)',
      '- Use header: Authorization: Bearer ps_pat_... (customer-only; ADMIN accounts cannot create or use PATs).',
      '- Scopes:',
      '  - read: Read orders, wishlist, notifications, shopping plans, and care plans.',
      '  - plan: Create, update, and archive shopping plans; manage care plans and care logs.',
      '  - order: Opt-in COD direct order placement and token-scoped order cancellation.',
      '- Safety Rules:',
      '  - Default-Deny: Endpoints without @AgentScope reject Agent PATs (403 AGENT_SCOPE_DENIED).',
      '  - VNPay Web Handoff Only: Agents cannot place VNPay orders directly; users must complete VNPay payment on the web via Shopping Plan Handoff.',
      '  - COD Opt-In: Direct Agent COD orders require verified email, a DRAFT shoppingPlanId, fixed shipping address configured on the PAT, and obey daily order count & subtotal limits.',
      '',
      '## API Documentation',
      `- Swagger UI: ${publicBaseUrl}/docs`,
      `- OpenAPI JSON: ${publicBaseUrl}/docs-json`,
      '',
    ].join('\n');
  }

  private normalizeUrl(rawValue: string | undefined, fallback: string): string {
    const trimmed = rawValue?.trim();
    const candidate = trimmed && trimmed.length > 0 ? trimmed : fallback;
    return candidate.replace(/\/+$/, '');
  }
}
