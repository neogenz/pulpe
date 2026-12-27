import {
  Controller,
  Get,
  VERSION_NEUTRAL,
  NotFoundException,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { McpOAuthProvider } from '../oauth/mcp-oauth.provider';

/**
 * RFC 9728 protected resource metadata. Lets a client discover the
 * isolated authorization server from a bare 401. Public and static.
 */
@ApiExcludeController()
@SkipThrottle()
@Controller({
  path: '.well-known/oauth-protected-resource',
  version: VERSION_NEUTRAL,
})
export class ProtectedResourceMetadataController {
  constructor(private readonly oauth: McpOAuthProvider) {}

  @Get()
  root() {
    if (!this.oauth.enabled) throw new NotFoundException();
    const { resource } = this.oauth;
    return {
      resource: resource.href,
      authorization_servers: [`${resource.origin}/`],
      bearer_methods_supported: ['header'],
      resource_name: 'Pulpe',
      scopes_supported: ['mcp'],
    };
  }
}
