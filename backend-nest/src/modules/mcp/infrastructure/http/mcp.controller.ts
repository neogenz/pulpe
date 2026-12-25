import {
  All,
  Body,
  Controller,
  Req,
  Res,
  UseGuards,
  VERSION_NEUTRAL,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Response } from 'express';
import { ClsService } from 'nestjs-cls';
import {
  McpServer,
  type ToolCallback,
} from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ZodRawShapeCompat } from '@modelcontextprotocol/sdk/server/zod-compat.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import { accountCurrency } from '@common/utils/account-currency';
import { ListToolsUseCase } from '../../application/list-tools.use-case';
import { CallToolUseCase } from '../../application/call-tool.use-case';
import { annotationsOf, type McpTool } from '../../domain/mcp-tool.entity';
import { McpTokenGuard, type McpRequest } from '../auth/mcp-token.guard';
import { describeToolError } from './describe-tool-error';

/**
 * Streamable HTTP endpoint, stateless: one `McpServer` per request, no
 * session id. The tools call Pulpe use cases in process, as the user the guard
 * attached to the request.
 */
@ApiExcludeController()
@Controller({ path: 'mcp', version: VERSION_NEUTRAL })
@UseGuards(McpTokenGuard)
export class McpController {
  constructor(
    private readonly listTools: ListToolsUseCase,
    private readonly callTool: CallToolUseCase,
    private readonly cls: ClsService,
    @InjectPinoLogger(McpController.name)
    private readonly logger: InfoLogger,
  ) {}

  @All()
  async handle(
    @Req() request: McpRequest,
    @Res() response: Response,
    @Body() body: unknown,
  ): Promise<void> {
    const server = this.#buildServer(request);
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    response.on('close', () => {
      void transport.close();
      void server.close();
    });
    await server.connect(transport);
    // Same CLS contract as an `api/*` request, opened here because the CLS
    // middleware is mounted under the global prefix only.
    await this.cls.runWith(
      { user: request.user, supabase: request.supabase } as never,
      () => transport.handleRequest(request, response, withToolArguments(body)),
    );
  }

  #buildServer(request: McpRequest): McpServer {
    const server = new McpServer({ name: 'pulpe', version: '1' });
    for (const tool of this.listTools.execute(request.mcpConnection!.mode)) {
      this.#register(server, request, tool);
    }
    return server;
  }

  #register(server: McpServer, request: McpRequest, tool: McpTool): void {
    const callback: ToolCallback<ZodRawShapeCompat> = async (args) => {
      try {
        const { text } = await this.callTool.execute(
          request.mcpConnection!,
          tool.name,
          args,
        );
        return {
          content: [
            {
              type: 'text',
              text: `Devise des montants : ${accountCurrency(request.user!.currency, this.logger)}.\n${text}`,
            },
          ],
        };
      } catch (error) {
        return {
          isError: true,
          content: [{ type: 'text', text: describeToolError(error) }],
        };
      }
    };
    server.registerTool(
      tool.name,
      {
        title: tool.title,
        description: tool.description,
        inputSchema: tool.inputSchema as ZodRawShapeCompat,
        annotations: annotationsOf(tool),
      },
      callback,
    );
  }
}

/**
 * `arguments` is optional on `tools/call`, but the SDK parses an absent one
 * against the tool's object schema and refuses even a tool without parameters.
 */
function withToolArguments(body: unknown): unknown {
  const message = body as {
    method?: unknown;
    params?: { arguments?: unknown };
  } | null;
  if (
    message?.method !== 'tools/call' ||
    !message.params ||
    message.params.arguments !== undefined
  ) {
    return body;
  }
  return { ...message, params: { ...message.params, arguments: {} } };
}
