import { type ConfigService } from '@nestjs/config';
import { LlmsService } from './llms.service';

function createConfigService(values: Record<string, string | undefined> = {}): ConfigService {
  return {
    get: jest.fn((key: string) => values[key]),
  } as unknown as ConfigService;
}

describe('LlmsService (T-414)', () => {
  describe('getLlmsTxt', () => {
    it('should include PlantShop overview, MCP_PUBLIC_URL, and Agent Hub PAT URL (FR-035)', () => {
      const service = new LlmsService(
        createConfigService({
          PUBLIC_BASE_URL: 'https://api.plantshop.vn',
          FRONTEND_BASE_URL: 'https://plantshop.vn',
          MCP_PUBLIC_URL: 'https://mcp.plantshop.vn/mcp',
        }),
      );

      const content = service.getLlmsTxt();

      expect(content).toContain('# PlantShop API — Agent Discovery (llms.txt)');
      expect(content).toContain('PlantShop is an e-commerce platform');
      expect(content).toContain('Endpoint: https://mcp.plantshop.vn/mcp');
      expect(content).toContain(
        'list_categories, search_products, get_product_detail, recommend_plants',
      );
      expect(content).toContain('Customer PAT Setup (Agent Hub): https://plantshop.vn/agent-hub');
    });

    it('should document all 3 PAT scopes (read, plan, order) and Default-Deny safety rules', () => {
      const service = new LlmsService(createConfigService());

      const content = service.getLlmsTxt();

      expect(content).toContain('Authorization: Bearer ps_pat_...');
      expect(content).toContain('ADMIN accounts cannot create or use PATs');
      expect(content).toContain('- read:');
      expect(content).toContain('- plan:');
      expect(content).toContain('- order:');
      expect(content).toContain('Default-Deny:');
      expect(content).toContain('403 AGENT_SCOPE_DENIED');
    });

    it('should document VNPay Web Handoff and COD opt-in rules (FR-035, ADR-017)', () => {
      const service = new LlmsService(createConfigService());

      const content = service.getLlmsTxt();

      expect(content).toContain('VNPay Web Handoff Only');
      expect(content).toContain('Shopping Plan Handoff');
      expect(content).toContain('COD Opt-In:');
      expect(content).toContain('verified email');
      expect(content).toContain('DRAFT shoppingPlanId');
      expect(content).toContain('fixed shipping address');
    });

    it('should include Swagger /docs and /docs-json URLs based on PUBLIC_BASE_URL', () => {
      const service = new LlmsService(
        createConfigService({
          PUBLIC_BASE_URL: 'https://api.plantshop.vn',
        }),
      );

      const content = service.getLlmsTxt();

      expect(content).toContain('Swagger UI: https://api.plantshop.vn/docs');
      expect(content).toContain('OpenAPI JSON: https://api.plantshop.vn/docs-json');
    });

    it('should strip trailing slashes from configured base URLs and fall back to defaults when blank', () => {
      const trimmedService = new LlmsService(
        createConfigService({
          PUBLIC_BASE_URL: '  https://api.plantshop.vn///  ',
          FRONTEND_BASE_URL: 'https://plantshop.vn/',
          MCP_PUBLIC_URL: 'https://mcp.plantshop.vn/mcp//',
        }),
      );

      const trimmedContent = trimmedService.getLlmsTxt();
      expect(trimmedContent).toContain('Endpoint: https://mcp.plantshop.vn/mcp');
      expect(trimmedContent).toContain('https://plantshop.vn/agent-hub');
      expect(trimmedContent).toContain('Swagger UI: https://api.plantshop.vn/docs');
      expect(trimmedContent).toContain('OpenAPI JSON: https://api.plantshop.vn/docs-json');

      const fallbackService = new LlmsService(
        createConfigService({
          PUBLIC_BASE_URL: '   ',
          FRONTEND_BASE_URL: undefined,
          MCP_PUBLIC_URL: '',
        }),
      );

      const fallbackContent = fallbackService.getLlmsTxt();
      expect(fallbackContent).toContain('Endpoint: http://localhost:3001/mcp');
      expect(fallbackContent).toContain('http://localhost:5173/agent-hub');
      expect(fallbackContent).toContain('Swagger UI: http://localhost:3000/docs');
      expect(fallbackContent).toContain('OpenAPI JSON: http://localhost:3000/docs-json');
    });
  });
});
